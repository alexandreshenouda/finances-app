/**
 * Import du relevé de compte-titres Revolut (Invest → Documents → Actions → Relevé de compte, CSV).
 *
 * Le fichier ne porte ni ISIN ni identifiant de compte ni identifiant d'opération. On en tire un
 * journal d'opérations (`InvestmentOp`), source de vérité du compte : positions (quantité, PRU),
 * liquidités et flux (versements, retraits, dividendes) en sont recalculés à chaque import.
 *
 * Pas de doublon d'un import à l'autre, par deux mécanismes indépendants :
 *  1. chaque ligne a une empreinte stable (`opFingerprint`) ;
 *  2. un fichier fait foi sur sa fenêtre [première ; dernière opération] : le store y remplace
 *     les opérations existantes (`mergeInvestmentOps`). Même si Revolut change son format (et donc
 *     les empreintes), les anciennes lignes de la fenêtre disparaissent.
 */
import { persistExternalAccounts } from '../connectors';
import type { ExternalAccount, ExternalCashFlow, ExternalHolding } from '../connectors/types';
import { todayKey, uid } from '../format';
import i18next from '../i18n';
import { useStore } from '../store';
import {
  CURRENCIES,
  type Account,
  type AccountType,
  type Currency,
  type FxRates,
  type InvestmentOp,
  type InvestmentOpKind,
} from '../types';

/** Opération lue dans un fichier, avant rattachement à un compte. */
export type ParsedOp = Omit<InvestmentOp, 'id' | 'accountId'>;

export interface RevolutCsvParse {
  ops: ParsedOp[];
  /** Types inconnus ou lignes illisibles : ignorés (jamais devinés), comptés pour l'aperçu. */
  skipped: { type: string; count: number }[];
  /** Fenêtre couverte par le fichier (horodatages ISO), absente si aucune opération. */
  window?: { from: string; to: string };
  /** Nombre de lignes de données du fichier. */
  rows: number;
}

export class RevolutCsvError extends Error {}

/** Colonnes attendues (en-têtes anglais, quelle que soit la langue de l'app Revolut). */
const COLUMNS = {
  date: 'date',
  ticker: 'ticker',
  type: 'type',
  quantity: 'quantity',
  price: 'price per share',
  amount: 'total amount',
  currency: 'currency',
  fxRate: 'fx rate',
} as const;

const EXACT_TYPES: Record<string, InvestmentOpKind> = {
  'BUY - MARKET': 'buy',
  'BUY - LIMIT': 'buy',
  'BUY - STOP': 'buy',
  'SELL - MARKET': 'sell',
  'SELL - LIMIT': 'sell',
  'SELL - STOP': 'sell',
  'STOCK SPLIT': 'split',
  DIVIDEND: 'dividend',
  'DIVIDEND TAX (CORRECTION)': 'dividend_tax',
  'CASH TOP-UP': 'deposit',
  'CASH WITHDRAWAL': 'withdrawal',
  'CUSTODY FEE': 'fee',
  'STOCKS PROMOTION REWARD': 'reward',
};

/** Type Revolut → nature de l'opération ; `undefined` = inconnu (ignoré et signalé). */
export function revolutKind(type: string): InvestmentOpKind | undefined {
  const t = type.trim().toUpperCase().replace(/\s+/g, ' ');
  // Migration des titres / espèces entre entités Revolut : ni achat ni versement.
  if (t.startsWith('TRANSFER FROM REVOLUT')) return 'transfer';
  return EXACT_TYPES[t];
}

/** Découpe un CSV (RFC 4180 : guillemets, guillemets doublés, CRLF, BOM). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/**
 * Nombre d'un relevé : `0,76672417`, `1.5`, `$1,234.56`, `-€30.93`, `USD 3`, `1 234,5`.
 * Un montant (`money`) au format anglo-saxon traite `1,234` comme un séparateur de milliers ;
 * une quantité, comme une virgule décimale.
 */
export function parseNumber(raw: string | undefined, money = false): number | undefined {
  if (raw === undefined) return undefined;
  let s = raw.replace(/[\s  ]/g, '');
  const negative = /^-|^\(.*\)$|-(?=[\d.,])/.test(s);
  s = s.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return undefined;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    // Les deux : le dernier est le séparateur décimal.
    s = lastDot > lastComma ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
  } else if (lastComma >= 0) {
    const thousands = money && /^\d{1,3}(,\d{3})+$/.test(s) && !s.startsWith('0,');
    s = thousands ? s.replace(/,/g, '') : s.replace(/,(?=.*,)/g, '').replace(',', '.');
  } else if ((s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, ''); // 1.234.567
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return undefined;
  return negative ? -n : n;
}

/**
 * Horodatage → ISO UTC à la milliseconde. Revolut écrit 3 ou 6 décimales selon les lignes ;
 * on tronque à 3 sans passer par `Date` (Hermes ne lit pas toujours 6 décimales).
 */
export function normalizeTimestamp(raw: string): string | undefined {
  let s = raw.trim();
  // Variante jour/mois/année : remise en ordre ISO.
  s = s.replace(/^(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1');
  const m = s.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::(\d{2}))?(?:[.,](\d+))?)?\s*(Z|[+-]\d{2}:?\d{2})?$/);
  if (!m) return undefined;
  const [, day, hm = '00:00', sec = '00', frac = '', zone] = m;
  const base = `${day}T${hm}:${sec}.${(frac + '000').slice(0, 3)}`;
  if (!zone || zone === 'Z') return `${base}Z`;
  const ms = Date.parse(`${base}${zone.length === 5 ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone}`);
  return Number.isNaN(ms) ? undefined : new Date(ms).toISOString();
}

/** Forme canonique d'un nombre pour l'empreinte (`0,50` et `0.5` donnent la même chose). */
function canon(n: number | undefined): string {
  return n === undefined ? '' : String(Number(n.toPrecision(12)));
}

/** Empreinte d'une ligne : stable d'un export à l'autre tant que la ligne ne change pas. */
export function opFingerprint(op: Pick<ParsedOp, 'timestamp' | 'sourceType' | 'ticker' | 'quantity' | 'amount' | 'currency'>): string {
  return [
    'rv',
    op.timestamp,
    op.sourceType.trim().toUpperCase(),
    op.ticker ?? '',
    canon(op.quantity),
    canon(op.amount),
    op.currency,
  ].join('|');
}

/** Marge autour de la fenêtre d'un fichier : un export qui arrondit les heures (µs → ms → s)
 *  déplace ses lignes extrêmes de moins d'une seconde ; sans marge, l'ancienne version d'une ligne
 *  de bord tomberait hors fenêtre et serait gardée en double. */
const WINDOW_MARGIN_MS = 1_000;

/** Fenêtre couverte par un fichier : de la première à la dernière opération, ± `WINDOW_MARGIN_MS`
 *  (bornes à la seconde). */
export function fileWindow(first: string, last: string): { from: string; to: string } {
  const floorSec = (iso: string) => Math.floor(Date.parse(iso) / 1000) * 1000;
  return {
    from: new Date(floorSec(first) - WINDOW_MARGIN_MS).toISOString(),
    to: new Date(floorSec(last) + WINDOW_MARGIN_MS + 999).toISOString(),
  };
}

/**
 * Relevé consolidé Revolut (export multi-produits, dans la langue de l'app) : sections séparées par
 * des lignes `---------`, intitulées « … Récapitulatifs » / « … Relevés de transactions »
 * (« Summaries » / « Transaction statements » en anglais), avec une section « Investment Services »
 * dont le nom reste en anglais. Il ne contient pas le journal d'opérations du compte Actions.
 */
export function isConsolidatedStatement(rows: string[][]): boolean {
  const first = rows.map((r) => r[0]?.trim() ?? '');
  const separators = first.filter((c) => /^-{5,}$/.test(c)).length;
  const investment = first.some((c) => /^investment services\b/i.test(c));
  return separators >= 2 && investment;
}

/** Lit un relevé de compte Revolut (CSV). Lève `RevolutCsvError` si le fichier n'en est pas un. */
export function parseRevolutCsv(text: string): RevolutCsvParse {
  const rows = parseCsv(text);
  if (rows.length === 0) throw new RevolutCsvError(i18next.t('errors.rv_fichier_vide'));
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = {} as Record<keyof typeof COLUMNS, number>;
  const missing: string[] = [];
  for (const [key, name] of Object.entries(COLUMNS) as [keyof typeof COLUMNS, string][]) {
    col[key] = header.indexOf(name);
    if (col[key] < 0 && key !== 'fxRate' && key !== 'price') missing.push(name);
  }
  if (missing.length > 0) {
    // Erreur fréquente : le « relevé consolidé » (comptes courants, fonds monétaires, section
    // « Investment Services ») au lieu du relevé du compte Actions. Le dire plutôt que lister
    // des colonnes manquantes, qui laisse croire à un problème de langue.
    if (isConsolidatedStatement(rows)) throw new RevolutCsvError(i18next.t('errors.rv_releve_consolide'));
    throw new RevolutCsvError(i18next.t('errors.rv_format_inconnu', { columns: missing.join(', ') }));
  }

  const ops: ParsedOp[] = [];
  const skipped = new Map<string, number>();
  const skip = (type: string) => skipped.set(type, (skipped.get(type) ?? 0) + 1);
  const seen = new Map<string, number>();
  const data = rows.slice(1);

  for (const r of data) {
    const cell = (k: keyof typeof COLUMNS) => (col[k] >= 0 ? r[col[k]]?.trim() ?? '' : '');
    const sourceType = cell('type');
    const kind = revolutKind(sourceType);
    const timestamp = normalizeTimestamp(cell('date'));
    const currency = cell('currency').toUpperCase();
    const amount = parseNumber(cell('amount'), true);
    if (!kind || !timestamp || !currency || amount === undefined) {
      skip(sourceType || '?');
      continue;
    }
    const ticker = cell('ticker').toUpperCase() || undefined;
    const quantity = parseNumber(cell('quantity'));
    if ((kind === 'buy' || kind === 'sell' || kind === 'split') && (!ticker || quantity === undefined)) {
      skip(sourceType);
      continue;
    }
    const fxRate = parseNumber(cell('fxRate'));
    const op: ParsedOp = {
      externalId: '',
      timestamp,
      kind,
      ticker,
      quantity,
      price: parseNumber(cell('price'), true),
      amount,
      currency,
      fxRate: fxRate && fxRate > 0 ? fxRate : undefined,
      sourceType,
      source: 'revolut-csv',
    };
    // Lignes strictement identiques (même horodatage) : numérotées dans l'ordre du fichier.
    // Elles partagent leur horodatage, donc tout export qui en contient une les contient toutes.
    const base = opFingerprint(op);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    op.externalId = n === 1 ? base : `${base}#${n}`;
    ops.push(op);
  }

  ops.sort((a, b) => (a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : 0));
  return {
    ops,
    skipped: [...skipped].map(([type, count]) => ({ type, count })),
    window: ops.length > 0 ? fileWindow(ops[0].timestamp, ops[ops.length - 1].timestamp) : undefined,
    rows: data.length,
  };
}

/** Effet d'une opération sur les espèces, dans sa devise (le signe du fichier n'est pas fiable). */
export function cashEffect(op: Pick<ParsedOp, 'kind' | 'amount'>): number {
  const a = Math.abs(op.amount);
  switch (op.kind) {
    case 'buy':
    case 'withdrawal':
    case 'fee':
      return -a;
    case 'sell':
    case 'dividend':
    case 'deposit':
    case 'reward':
      return a;
    case 'dividend_tax':
      return op.amount; // correction : dans un sens ou dans l'autre, signe du fichier
    case 'split':
    case 'transfer':
      return 0;
  }
}

/** Montant d'une ligne en EUR au taux de la ligne (« FX Rate » = unités de la devise pour 1 €). */
export function opAmountEur(op: Pick<ParsedOp, 'amount' | 'currency' | 'fxRate'>, rates?: FxRates): number {
  if (op.currency === 'EUR') return op.amount;
  if (op.fxRate) return op.amount / op.fxRate;
  const r = rates?.[op.currency as Currency];
  return r !== undefined ? op.amount * r : op.amount;
}

const EPS = 1e-8;

export interface LedgerPosition {
  ticker: string;
  quantity: number;
  /** Coût de revient total en EUR (taux de change du jour de chaque achat). */
  costEur: number;
  /** Dernier cours connu (achat / vente), en EUR. */
  lastPriceEur: number;
}

export interface LedgerState {
  positions: LedgerPosition[];
  /** Liquidités recalculées, par devise. */
  cash: Record<string, number>;
  /** Dernier taux de change vu par devise (repli pour une devise non gérée par l'app). */
  lastFx: Record<string, number>;
  warnings: string[];
}

/**
 * Rejoue le journal dans l'ordre chronologique. PRU = coût cumulé des achats / quantité (méthode
 * du prix moyen pondéré) ; une vente réduit le coût au prorata, sans changer le PRU ; un split
 * ajoute les titres reçus (quantité de la ligne) à coût constant.
 */
export function replayLedger(ops: Pick<ParsedOp, 'timestamp' | 'kind' | 'ticker' | 'quantity' | 'price' | 'amount' | 'currency' | 'fxRate'>[]): LedgerState {
  const sorted = [...ops].sort((a, b) => (a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : 0));
  const pos = new Map<string, LedgerPosition>();
  const cash: Record<string, number> = {};
  const lastFx: Record<string, number> = {};
  const oversold = new Set<string>();

  for (const op of sorted) {
    cash[op.currency] = (cash[op.currency] ?? 0) + cashEffect(op);
    if (op.fxRate) lastFx[op.currency] = op.fxRate;
    if (!op.ticker || op.quantity === undefined) continue;
    const q = Math.abs(op.quantity);
    const p = pos.get(op.ticker) ?? { ticker: op.ticker, quantity: 0, costEur: 0, lastPriceEur: 0 };
    const priceEur = op.price !== undefined ? Math.abs(opAmountEur({ ...op, amount: op.price })) : undefined;
    if (op.kind === 'buy') {
      p.quantity += q;
      p.costEur += Math.abs(opAmountEur(op));
      if (priceEur) p.lastPriceEur = priceEur;
    } else if (op.kind === 'sell') {
      if (q > p.quantity + EPS) oversold.add(op.ticker);
      const sold = Math.min(q, p.quantity);
      p.costEur = p.quantity > EPS ? p.costEur * (1 - sold / p.quantity) : 0;
      p.quantity -= sold;
      if (priceEur) p.lastPriceEur = priceEur;
    } else if (op.kind === 'split') {
      p.quantity += op.quantity;
    } else continue;
    if (p.quantity < EPS) pos.delete(op.ticker);
    else pos.set(op.ticker, p);
  }

  const warnings: string[] = [];
  if (oversold.size > 0) {
    warnings.push(i18next.t('errors.rv_historique_incomplet', { tickers: [...oversold].join(', ') }));
  }
  for (const [cur, amount] of Object.entries(cash)) {
    if (amount < -0.005) {
      warnings.push(i18next.t('errors.rv_especes_negatives', { currency: cur, amount: amount.toFixed(2) }));
      cash[cur] = 0;
    }
  }
  return {
    positions: [...pos.values()].sort((a, b) => a.ticker.localeCompare(b.ticker)),
    cash,
    lastFx,
    warnings,
  };
}

/** Liquidités en EUR : taux courants pour les devises gérées, sinon dernier taux du relevé. */
export function cashEur(state: Pick<LedgerState, 'cash' | 'lastFx'>, rates: FxRates): number {
  let total = 0;
  for (const [cur, amount] of Object.entries(state.cash)) {
    if ((CURRENCIES as string[]).includes(cur)) total += amount * (rates[cur as Currency] ?? 1);
    else total += state.lastFx[cur] ? amount / state.lastFx[cur] : 0;
  }
  return total;
}

const FLOW_KINDS: Partial<Record<InvestmentOpKind, ExternalCashFlow['kind']>> = {
  deposit: 'deposit',
  withdrawal: 'withdrawal',
  dividend: 'dividend',
};

/** Versements, retraits et dividendes du journal, en EUR au taux de chaque ligne. */
export function ledgerCashFlows(ops: Pick<ParsedOp, 'externalId' | 'timestamp' | 'kind' | 'ticker' | 'amount' | 'currency' | 'fxRate'>[], rates?: FxRates): ExternalCashFlow[] {
  const flows: ExternalCashFlow[] = [];
  for (const op of ops) {
    const kind = FLOW_KINDS[op.kind];
    if (!kind) continue;
    const amountEur = Math.abs(opAmountEur(op, rates));
    if (amountEur === 0) continue;
    flows.push({
      externalId: op.externalId,
      date: todayKey(new Date(op.timestamp)),
      kind,
      amountEur: Math.round(amountEur * 100) / 100,
      label: op.ticker,
    });
  }
  return flows;
}

/** Ligne de la position : cotée sur Yahoo par son ticker, valorisée en EUR (PRU au taux d'achat). */
export function positionHolding(p: LedgerPosition): ExternalHolding {
  return {
    name: p.ticker,
    symbol: p.ticker,
    sourceKey: `revolut:${p.ticker}`,
    priceSource: 'yahoo',
    priceIsEstimate: true,
    quantity: p.quantity,
    unitPriceEur: p.lastPriceEur,
    buyPriceEur: p.quantity > 0 ? p.costEur / p.quantity : undefined,
  };
}

/** Compte « connecteur » recalculé à partir du journal complet du compte. */
export function buildRevolutAccount(
  ops: ParsedOp[],
  rates: FxRates,
  target: { externalId: string; name: string; type: AccountType }
): { account: ExternalAccount; warnings: string[] } {
  const state = replayLedger(ops);
  const sorted = [...ops].sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
  const first = sorted[0];
  return {
    account: {
      externalId: target.externalId,
      name: target.name,
      type: target.type,
      institution: 'Revolut',
      cashBalanceEur: Math.round(cashEur(state, rates) * 100) / 100,
      holdings: state.positions.map(positionHolding),
      cashFlows: ledgerCashFlows(sorted, rates),
      // Le journal est complet pour ce compte : les flux importés absents sont purgés.
      cashFlowsSince: first ? todayKey(new Date(first.timestamp)) : undefined,
    },
    warnings: state.warnings,
  };
}

/** Effet d'un import sur le journal existant d'un compte (aperçu avant écriture). */
export function previewMerge(
  existing: Pick<InvestmentOp, 'externalId' | 'timestamp'>[],
  parse: Pick<RevolutCsvParse, 'ops' | 'window'>
): { added: number; unchanged: number; removed: number } {
  if (!parse.window) return { added: 0, unchanged: 0, removed: 0 };
  const { from, to } = parse.window;
  const incoming = new Set(parse.ops.map((o) => o.externalId));
  const replaced = existing.filter((o) => incoming.has(o.externalId) || (o.timestamp >= from && o.timestamp <= to));
  const kept = new Set(replaced.map((o) => o.externalId));
  const unchanged = parse.ops.filter((o) => kept.has(o.externalId)).length;
  return {
    added: parse.ops.length - unchanged,
    unchanged,
    removed: replaced.filter((o) => !incoming.has(o.externalId)).length,
  };
}

/** Où écrire l'import : un compte déjà alimenté par un relevé Revolut, ou un nouveau compte. */
export type RevolutImportTarget = { accountId: string } | { newAccount: { name: string; type: AccountType } };

/** Comptes alimentés par l'import Revolut (cibles possibles d'un nouvel import). */
export function revolutImportAccounts() {
  const { accounts, connections } = useStore.getState();
  const ids = new Set(connections.filter((c) => c.provider === 'revolut').map((c) => c.id));
  return accounts.filter((a) => a.connectionId && ids.has(a.connectionId) && a.externalId?.startsWith('revolut-csv-'));
}

/**
 * Écrit un relevé lu par `parseRevolutCsv` : fusion du journal (fenêtre du fichier), puis
 * recalcul complet du compte (lignes, liquidités, flux, snapshot du jour) via
 * `persistExternalAccounts`, comme une synchro de connecteur.
 */
export function applyRevolutImport(parse: RevolutCsvParse, target: RevolutImportTarget): { accountId: string; warnings: string[] } {
  if (!parse.window) throw new RevolutCsvError(i18next.t('errors.rv_aucune_operation'));
  const store = useStore.getState();
  const conn =
    store.connections.find((c) => c.provider === 'revolut') ??
    store.upsertConnection({ provider: 'revolut', label: 'Revolut' });

  let account: Account | undefined;
  if ('accountId' in target) {
    account = revolutImportAccounts().find((a) => a.id === target.accountId);
    if (!account) throw new RevolutCsvError(i18next.t('errors.rv_compte_introuvable'));
  } else {
    account = store.upsertAccount({
      name: target.newAccount.name,
      type: target.newAccount.type,
      institution: 'Revolut',
      cashBalance: 0,
      connectionId: conn.id,
      externalId: `revolut-csv-${uid()}`,
    });
  }
  const accountConn = useStore.getState().connections.find((c) => c.id === account!.connectionId) ?? conn;

  useStore.getState().mergeInvestmentOps(account.id, parse.ops, parse.window);
  const ledger = useStore.getState().investmentOps.filter((o) => o.accountId === account!.id);
  const { account: ext, warnings } = buildRevolutAccount(ledger, useStore.getState().fxRates, {
    externalId: account.externalId!,
    name: account.name,
    type: account.type,
  });
  persistExternalAccounts(accountConn, { accounts: [ext], warnings });
  return { accountId: account.id, warnings };
}
