/** Orchestrateur de synchronisation : identifiants → connecteur → mise à jour du store. */
import { todayKey, uid } from '../format';
import { toEur } from '../fx';
import i18next from '../i18n';
import { connectionSecretKey, getSecret } from '../secure';
import { useStore } from '../store';
import type { Connection, Holding } from '../types';
import { syncBinance, type BinanceCredentials } from './binance';
import { syncEnableBanking, type EnableBankingCredentials } from './enablebanking';
import { syncKraken, type KrakenCredentials } from './kraken';
import type { SyncResult } from './types';

/** Connexions dont la synchronisation exige une étape interactive (2FA) → pas de sync silencieuse. */
export const INTERACTIVE_PROVIDERS: Connection['provider'][] = ['traderepublic', 'fortuneo', 'boursobank'];

/** Connexions alimentées uniquement par import de fichier (relevé CSV) : rien à synchroniser. */
export const IMPORT_ONLY_PROVIDERS: Connection['provider'][] = ['revolut'];

/** Clé de rapprochement d'une ligne existante avec une ligne renvoyée par un connecteur. */
export function holdingMatchKey(h: { sourceKey?: string; isin?: string; symbol?: string; name: string }): string {
  if (h.sourceKey) return `k:${h.sourceKey}`;
  if (h.isin?.trim()) return `i:${h.isin.trim().toUpperCase()}`;
  if (h.symbol?.trim()) return `s:${h.symbol.trim().toUpperCase()}`;
  return `n:${h.name.trim().toLowerCase()}`;
}

export async function loadCredentials<T>(connectionId: string): Promise<T | null> {
  const raw = await getSecret(connectionSecretKey(connectionId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function runConnector(conn: Connection): Promise<SyncResult> {
  switch (conn.provider) {
    case 'binance': {
      const creds = await loadCredentials<BinanceCredentials>(conn.id);
      if (!creds) throw new Error(i18next.t('errors.identifiants_binance_manquants'));
      return syncBinance(creds);
    }
    case 'kraken': {
      const creds = await loadCredentials<KrakenCredentials>(conn.id);
      if (!creds) throw new Error(i18next.t('errors.identifiants_kraken_manquants'));
      return syncKraken(creds);
    }
    case 'enablebanking': {
      const creds = await loadCredentials<EnableBankingCredentials>(conn.id);
      if (!creds) throw new Error(i18next.t('errors.identifiants_eb_manquants'));
      return syncEnableBanking(creds);
    }
    case 'traderepublic':
      throw new Error(i18next.t('errors.tr_2fa_requise'));
    case 'fortuneo':
      throw new Error(i18next.t('errors.ft_sms_requis'));
    case 'boursobank':
      throw new Error(i18next.t('errors.bb_2fa_requise'));
    case 'revolut':
      throw new Error(i18next.t('errors.rv_import_seulement'));
  }
}

/**
 * Applique le résultat d'un connecteur au store : upsert des comptes liés,
 * remplacement de leurs lignes, snapshot EUR du jour. Réutilisé par la synchro
 * headless et par les connecteurs interactifs (Trade Republic, Fortuneo).
 */
export function persistExternalAccounts(conn: Connection, result: SyncResult): void {
  const now = new Date().toISOString();
  for (const ext of result.accounts) {
    const state = useStore.getState();
    const existing = state.accounts.find(
      (a) => a.connectionId === conn.id && a.externalId === ext.externalId
    );

    const account = state.upsertAccount({
      ...(existing ?? {}),
      id: existing?.id,
      name: existing?.name ?? ext.name,
      type: existing?.type ?? ext.type,
      institution: existing?.institution ?? ext.institution,
      cashBalance: ext.cashBalanceEur ?? (ext.holdings.length > 0 ? 0 : existing?.cashBalance ?? 0),
      connectionId: conn.id,
      externalId: ext.externalId,
      openingDate: existing?.openingDate ?? ext.openingDate,
      ...(ext.peaDepositsEur !== undefined
        ? { peaDeposits: ext.peaDepositsEur, peaCeiling: ext.peaCeilingEur }
        : {}),
    });

    if (ext.cashFlows && (ext.cashFlows.length > 0 || ext.cashFlowsSince)) {
      useStore.getState().mergeCashFlows(
        account.id,
        ext.cashFlows.map((f) => ({
          externalId: f.externalId,
          date: f.date,
          kind: f.kind,
          amount: f.amountEur,
          label: f.label,
          isin: f.isin,
        })),
        ext.cashFlowsSince
      );
    }

    // Lignes mises à jour EN PLACE (même id) : la classification (secteurs, pays, top 10, cooldown)
    // et le nom choisi par l'utilisateur survivent à la resynchro. Seules les lignes disparues
    // chez le fournisseur sont supprimées.
    const previous = new Map<string, Holding[]>();
    for (const h of useStore.getState().holdings.filter((h) => h.accountId === account.id)) {
      const key = holdingMatchKey(h);
      previous.set(key, [...(previous.get(key) ?? []), h]);
    }
    let total = ext.cashBalanceEur ?? 0;
    for (const h of ext.holdings) {
      const match = previous.get(holdingMatchKey(h))?.shift();
      const keepPrice = h.priceIsEstimate && match?.unitPrice !== undefined;
      const unitPrice = keepPrice ? match!.unitPrice! : h.unitPriceEur;
      useStore.getState().upsertHolding({
        ...(match ?? {}),
        id: match?.id ?? uid(),
        accountId: account.id,
        name: match?.name ?? h.name,
        // Une ligne repérée par `sourceKey` garde un ticker corrigé à la main.
        symbol: h.sourceKey && match?.symbol?.trim() ? match.symbol : h.symbol ?? match?.symbol,
        isin: h.isin ?? match?.isin,
        sourceKey: h.sourceKey ?? match?.sourceKey,
        priceSource: h.priceSource ?? 'exchange',
        quantity: h.quantity,
        unitPrice,
        unitPriceDate: keepPrice ? match!.unitPriceDate : now,
        // PRU fourni par le connecteur : alimente la +/- value latente du compte.
        buyPrice: h.buyPriceEur,
      });
      total += h.quantity * (keepPrice ? toEur(unitPrice, match!.currency, useStore.getState().fxRates) : unitPrice);
    }
    for (const gone of [...previous.values()].flat()) useStore.getState().deleteHolding(gone.id);

    useStore.getState().recordSnapshot(account.id, total, 'sync', todayKey());
  }
  useStore.getState().upsertConnection({ ...conn, lastSync: now, lastError: undefined });
}

/** Synchronise une connexion : comptes, lignes, snapshot du jour. */
export async function syncConnection(connectionId: string): Promise<{ warnings: string[] }> {
  const store = useStore.getState();
  const conn = store.connections.find((c) => c.id === connectionId);
  if (!conn) throw new Error(i18next.t('errors.connexion_inconnue'));

  try {
    const result = await runConnector(conn);
    persistExternalAccounts(conn, result);
    return { warnings: result.warnings };
  } catch (e: any) {
    useStore.getState().upsertConnection({ ...conn, lastError: String(e?.message ?? e) });
    throw e;
  }
}

/** Synchronise toutes les connexions ; n'échoue pas globalement si l'une échoue. */
export async function syncAllConnections(): Promise<{ warnings: string[]; errors: string[] }> {
  const { connections } = useStore.getState();
  const warnings: string[] = [];
  const errors: string[] = [];
  for (const conn of connections) {
    // Les connexions interactives (2FA) ne se synchronisent pas silencieusement.
    if (INTERACTIVE_PROVIDERS.includes(conn.provider) || IMPORT_ONLY_PROVIDERS.includes(conn.provider)) continue;
    try {
      const r = await syncConnection(conn.id);
      warnings.push(...r.warnings);
    } catch (e: any) {
      errors.push(i18next.t('errors.prefixe', { source: conn.label, message: e?.message ?? e }));
    }
  }
  return { warnings, errors };
}
