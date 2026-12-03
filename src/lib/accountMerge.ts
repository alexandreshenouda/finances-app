/**
 * Fusion d'un compte saisi à la main dans un compte synchronisé (connecteur ou import de
 * relevé). Cas d'usage : l'utilisateur suivait un compte à la main, puis le connecte — le
 * nouveau compte synchronisé n'a d'historique qu'à partir de la première synchro. La fusion
 * lui rattache l'historique du compte manuel, puis supprime ce dernier.
 *
 * Règle unique : **le compte synchronisé fait foi**. Sur toute période où il a ses propres
 * données, celles du compte manuel sont écartées ; le compte manuel ne complète que ce qui
 * manque (historique antérieur, champs descriptifs non renseignés). Logique pure : le store
 * applique le plan (`mergeAccounts`), l'écran l'affiche avant confirmation.
 */
import type { Account, CashFlow, Holding, InvestmentOp, Snapshot } from './types';

/** Champs descriptifs repris du compte manuel quand le compte synchronisé ne les a pas. */
export const MERGE_FILLABLE_FIELDS = ['institution', 'openingDate', 'ownershipPct', 'fees', 'peaDeposits'] as const;
export type MergeFillableField = (typeof MERGE_FILLABLE_FIELDS)[number];

export interface AccountMergeData {
  accounts: Account[];
  holdings: Holding[];
  snapshots: Snapshot[];
  cashFlows: CashFlow[];
  investmentOps: InvestmentOp[];
}

export interface AccountMergePlan {
  source: Account;
  target: Account;
  /** Compte cible après fusion (champs manquants complétés depuis le compte manuel). */
  merged: Account;
  /** Champs repris du compte manuel. */
  filledFields: MergeFillableField[];
  /** Premier jour de l'historique propre du compte synchronisé : les valeurs du compte manuel
   *  datées de ce jour ou après sont écartées. Absent : la cible n'a aucun historique. */
  syncedFrom?: string;
  /** Snapshots du compte manuel rattachés à la cible (`accountId` déjà réécrit). */
  snapshots: Snapshot[];
  snapshotsDropped: number;
  /** Premier jour des flux propres de la cible (mêmes règles que `syncedFrom`). */
  flowsFrom?: string;
  cashFlows: CashFlow[];
  cashFlowsDropped: number;
  /** Opérations de relevé rattachées : seulement si la cible tient elle-même un journal
   *  (compte alimenté par relevé), sans doublon d'empreinte. */
  investmentOps: InvestmentOp[];
  investmentOpsDropped: number;
  /** Lignes du compte manuel supprimées : celles du compte synchronisé viennent du fournisseur
   *  (une ligne déplacée serait de toute façon effacée à la synchro suivante). */
  holdingsDropped: number;
}

/** Un compte manuel peut être fusionné dans un compte synchronisé (jamais l'inverse). */
export function canMergeInto(source: Account, target: Account): boolean {
  return source.id !== target.id && !source.connectionId && !!target.connectionId;
}

/** Comptes candidats pour une fusion depuis `account` : les comptes synchronisés si `account`
 *  est manuel, les comptes manuels s'il est synchronisé. Même type d'abord, puis par nom. */
export function mergeCandidates(account: Account, accounts: Account[]): Account[] {
  return accounts
    .filter((a) => (account.connectionId ? canMergeInto(a, account) : canMergeInto(account, a)))
    .sort(
      (a, b) =>
        Number(b.type === account.type) - Number(a.type === account.type) || a.name.localeCompare(b.name)
    );
}

function minDate<T>(items: T[], date: (item: T) => string): string | undefined {
  let min: string | undefined;
  for (const item of items) {
    const d = date(item);
    if (min === undefined || d < min) min = d;
  }
  return min;
}

/**
 * Calcule la fusion de `sourceId` (compte manuel) dans `targetId` (compte synchronisé), ou
 * `undefined` si l'un des comptes est introuvable ou si la paire n'est pas fusionnable.
 */
export function planAccountMerge(
  data: AccountMergeData,
  sourceId: string,
  targetId: string
): AccountMergePlan | undefined {
  const source = data.accounts.find((a) => a.id === sourceId);
  const target = data.accounts.find((a) => a.id === targetId);
  if (!source || !target || !canMergeInto(source, target)) return undefined;

  const merged: Account = { ...target };
  const filledFields: MergeFillableField[] = [];
  for (const field of MERGE_FILLABLE_FIELDS) {
    if (target[field] === undefined && source[field] !== undefined) {
      (merged as unknown as Record<string, unknown>)[field] = source[field];
      filledFields.push(field);
    }
  }

  // Historique de valeur : la cible fait foi dès son premier snapshot (même jour compris).
  const syncedFrom = minDate(
    data.snapshots.filter((s) => s.accountId === targetId),
    (s) => s.date
  );
  const sourceSnapshots = data.snapshots.filter((s) => s.accountId === sourceId);
  const snapshots = sourceSnapshots
    .filter((s) => syncedFrom === undefined || s.date < syncedFrom)
    .map((s) => ({ ...s, accountId: targetId }));

  // Flux : même règle, à partir du premier flux de la cible (les connecteurs remontent un
  // historique de flux plus ancien que leur premier snapshot). Un flux déjà connu de la cible
  // (même `externalId`) n'est jamais dupliqué.
  const targetFlows = data.cashFlows.filter((f) => f.accountId === targetId);
  const flowsFrom = minDate(targetFlows, (f) => f.date);
  const targetFlowIds = new Set(targetFlows.map((f) => f.externalId).filter(Boolean));
  const sourceFlows = data.cashFlows.filter((f) => f.accountId === sourceId);
  const cashFlows = sourceFlows
    .filter(
      (f) => (flowsFrom === undefined || f.date < flowsFrom) && !(f.externalId && targetFlowIds.has(f.externalId))
    )
    .map((f) => ({ ...f, accountId: targetId }));

  // Journal d'opérations : utile seulement à un compte qui se reconstruit depuis son journal.
  const targetOps = data.investmentOps.filter((o) => o.accountId === targetId);
  const targetOpIds = new Set(targetOps.map((o) => o.externalId));
  const sourceOps = data.investmentOps.filter((o) => o.accountId === sourceId);
  const investmentOps =
    targetOps.length === 0
      ? []
      : sourceOps.filter((o) => !targetOpIds.has(o.externalId)).map((o) => ({ ...o, accountId: targetId }));

  return {
    source,
    target,
    merged,
    filledFields,
    syncedFrom,
    snapshots,
    snapshotsDropped: sourceSnapshots.length - snapshots.length,
    flowsFrom,
    cashFlows,
    cashFlowsDropped: sourceFlows.length - cashFlows.length,
    investmentOps,
    investmentOpsDropped: sourceOps.length - investmentOps.length,
    holdingsDropped: data.holdings.filter((h) => h.accountId === sourceId).length,
  };
}

/** Applique un plan à des données : le compte manuel et tout ce qui lui appartenait disparaissent,
 *  ce qui est repris est rattaché au compte synchronisé. */
export function applyAccountMerge<T extends AccountMergeData>(data: T, plan: AccountMergePlan): T {
  const sourceId = plan.source.id;
  return {
    ...data,
    accounts: data.accounts.filter((a) => a.id !== sourceId).map((a) => (a.id === plan.target.id ? plan.merged : a)),
    holdings: data.holdings.filter((h) => h.accountId !== sourceId),
    snapshots: [...data.snapshots.filter((s) => s.accountId !== sourceId), ...plan.snapshots],
    cashFlows: [...data.cashFlows.filter((f) => f.accountId !== sourceId), ...plan.cashFlows],
    investmentOps: [...data.investmentOps.filter((o) => o.accountId !== sourceId), ...plan.investmentOps],
  };
}
