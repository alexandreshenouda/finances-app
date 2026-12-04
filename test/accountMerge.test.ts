/** Tests de la fusion d'un compte manuel dans un compte synchronisé (`src/lib/accountMerge.ts`)
 *  et de son application par le store (`mergeAccounts`). Règle : le compte synchronisé fait foi. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyAccountMerge,
  canMergeInto,
  mergeCandidates,
  planAccountMerge,
  type AccountMergeData,
} from '@/lib/accountMerge';
import { useStore } from '@/lib/store';
import type { CashFlow, InvestmentOp } from '@/lib/types';
import { account, holding, snapshot } from './factories';

const manual = account({ id: 'man', name: 'PEA (manuel)', type: 'pea' });
const synced = account({ id: 'syn', name: 'PEA Bourso', type: 'pea', connectionId: 'c1', externalId: 'x1' });

function flow(over: Partial<CashFlow> & { accountId: string; date: string }): CashFlow {
  return { id: `f-${over.accountId}-${over.date}-${over.externalId ?? ''}`, kind: 'deposit', amount: 100, ...over };
}

function op(over: Partial<InvestmentOp> & { accountId: string; externalId: string }): InvestmentOp {
  return {
    id: `o-${over.accountId}-${over.externalId}`,
    timestamp: '2026-01-01T10:00:00.000Z',
    kind: 'buy',
    amount: 10,
    currency: 'USD',
    sourceType: 'BUY - MARKET',
    source: 'revolut-csv',
    ...over,
  };
}

function data(over: Partial<AccountMergeData> = {}): AccountMergeData {
  return { accounts: [manual, synced], holdings: [], snapshots: [], cashFlows: [], investmentOps: [], ...over };
}

describe('canMergeInto / mergeCandidates', () => {
  it('n’accepte que manuel → synchronisé', () => {
    expect(canMergeInto(manual, synced)).toBe(true);
    expect(canMergeInto(synced, manual)).toBe(false);
    expect(canMergeInto(manual, manual)).toBe(false);
    expect(canMergeInto(manual, account({ id: 'man2' }))).toBe(false);
    expect(canMergeInto(synced, account({ id: 'syn2', connectionId: 'c2' }))).toBe(false);
  });

  it('propose l’autre côté de la paire, même type d’abord puis par nom', () => {
    const cto = account({ id: 'cto', name: 'A CTO', type: 'cto', connectionId: 'c1' });
    const pea2 = account({ id: 'pea2', name: 'Z PEA', type: 'pea', connectionId: 'c2' });
    const manual2 = account({ id: 'man2', name: 'Livret', type: 'livret' });
    const all = [manual, synced, cto, pea2, manual2];
    expect(mergeCandidates(manual, all).map((a) => a.id)).toEqual(['syn', 'pea2', 'cto']);
    expect(mergeCandidates(synced, all).map((a) => a.id)).toEqual(['man', 'man2']);
  });
});

describe('planAccountMerge', () => {
  it('refuse une paire invalide ou un compte introuvable', () => {
    expect(planAccountMerge(data(), 'syn', 'man')).toBeUndefined();
    expect(planAccountMerge(data(), 'man', 'absent')).toBeUndefined();
    expect(planAccountMerge(data(), 'absent', 'syn')).toBeUndefined();
  });

  it('reprend l’historique antérieur à la synchro et écarte le reste (la synchro fait foi)', () => {
    const plan = planAccountMerge(
      data({
        snapshots: [
          snapshot({ accountId: 'man', date: '2025-01-01', value: 1000, gain: 50, cost: 950 }),
          snapshot({ accountId: 'man', date: '2026-05-31', value: 2000 }),
          snapshot({ accountId: 'man', date: '2026-06-01', value: 9999 }), // même jour que la synchro
          snapshot({ accountId: 'man', date: '2026-07-01', value: 9999 }), // après
          snapshot({ accountId: 'syn', date: '2026-06-01', value: 2100, source: 'sync' }),
          snapshot({ accountId: 'syn', date: '2026-06-15', value: 2200, source: 'sync' }),
        ],
      }),
      'man',
      'syn'
    )!;
    expect(plan.syncedFrom).toBe('2026-06-01');
    expect(plan.snapshots.map((s) => [s.accountId, s.date, s.value])).toEqual([
      ['syn', '2025-01-01', 1000],
      ['syn', '2026-05-31', 2000],
    ]);
    // La +/- value latente enregistrée avec le snapshot suit.
    expect(plan.snapshots[0]).toMatchObject({ gain: 50, cost: 950 });
    expect(plan.snapshotsDropped).toBe(2);
  });

  it('reprend tout l’historique quand le compte synchronisé n’en a pas encore', () => {
    const plan = planAccountMerge(
      data({ snapshots: [snapshot({ accountId: 'man', date: '2026-07-01', value: 1 })] }),
      'man',
      'syn'
    )!;
    expect(plan.syncedFrom).toBeUndefined();
    expect(plan.snapshots).toHaveLength(1);
    expect(plan.snapshotsDropped).toBe(0);
  });

  it('flux : garde ceux d’avant le premier flux synchronisé, jamais un doublon d’externalId', () => {
    const plan = planAccountMerge(
      data({
        cashFlows: [
          flow({ accountId: 'man', date: '2024-03-01' }),
          flow({ accountId: 'man', date: '2024-04-01', externalId: 'tr-1' }), // déjà connu de la cible
          flow({ accountId: 'man', date: '2025-09-01' }), // couvert par la synchro
          flow({ accountId: 'syn', date: '2025-01-01', externalId: 'tr-1' }),
        ],
      }),
      'man',
      'syn'
    )!;
    expect(plan.flowsFrom).toBe('2025-01-01');
    expect(plan.cashFlows.map((f) => [f.accountId, f.date])).toEqual([['syn', '2024-03-01']]);
    expect(plan.cashFlowsDropped).toBe(2);
  });

  it('flux : tout est repris quand la cible n’en a aucun', () => {
    const plan = planAccountMerge(data({ cashFlows: [flow({ accountId: 'man', date: '2026-01-01' })] }), 'man', 'syn')!;
    expect(plan.cashFlows).toHaveLength(1);
    expect(plan.cashFlowsDropped).toBe(0);
  });

  it('journal d’opérations : repris sans doublon seulement si la cible tient un journal', () => {
    const ops = [op({ accountId: 'man', externalId: 'a' }), op({ accountId: 'man', externalId: 'b' })];
    const noLedger = planAccountMerge(data({ investmentOps: ops }), 'man', 'syn')!;
    expect(noLedger.investmentOps).toEqual([]);
    expect(noLedger.investmentOpsDropped).toBe(2);

    const ledger = planAccountMerge(
      data({ investmentOps: [...ops, op({ accountId: 'syn', externalId: 'b' })] }),
      'man',
      'syn'
    )!;
    expect(ledger.investmentOps.map((o) => [o.accountId, o.externalId])).toEqual([['syn', 'a']]);
    expect(ledger.investmentOpsDropped).toBe(1);
  });

  it('garde les champs du compte synchronisé et ne complète que les manquants', () => {
    const src = {
      ...manual,
      name: 'Autre nom',
      type: 'cto' as const,
      cashBalance: 42,
      institution: 'Banque manuelle',
      openingDate: '2019-04-02',
      ownershipPct: 50,
      fees: { managementPct: 0.5 },
      peaDeposits: 30_000,
    };
    const tgt = { ...synced, institution: 'BoursoBank', cashBalance: 7 };
    const plan = planAccountMerge(data({ accounts: [src, tgt] }), 'man', 'syn')!;
    expect(plan.merged).toMatchObject({
      id: 'syn',
      name: 'PEA Bourso',
      type: 'pea',
      cashBalance: 7,
      connectionId: 'c1',
      externalId: 'x1',
      institution: 'BoursoBank',
      openingDate: '2019-04-02',
      ownershipPct: 50,
      fees: { managementPct: 0.5 },
      peaDeposits: 30_000,
    });
    expect(plan.filledFields).toEqual(['openingDate', 'ownershipPct', 'fees', 'peaDeposits']);
  });

  it('compte les lignes du compte manuel, qui ne sont pas reprises', () => {
    const plan = planAccountMerge(
      data({ holdings: [holding({ accountId: 'man' }), holding({ accountId: 'man' }), holding({ accountId: 'syn' })] }),
      'man',
      'syn'
    )!;
    expect(plan.holdingsDropped).toBe(2);
  });
});

describe('applyAccountMerge', () => {
  it('supprime le compte manuel et tout ce qui lui appartenait, sans toucher aux autres comptes', () => {
    const other = account({ id: 'oth' });
    const d = data({
      accounts: [manual, synced, other],
      holdings: [holding({ id: 'hm', accountId: 'man' }), holding({ id: 'hs', accountId: 'syn' })],
      snapshots: [
        snapshot({ id: 's1', accountId: 'man', date: '2025-01-01', value: 1 }),
        snapshot({ id: 's2', accountId: 'man', date: '2026-08-01', value: 2 }),
        snapshot({ id: 's3', accountId: 'syn', date: '2026-06-01', value: 3 }),
        snapshot({ id: 's4', accountId: 'oth', date: '2025-01-01', value: 4 }),
      ],
      cashFlows: [flow({ accountId: 'man', date: '2025-01-01' }), flow({ accountId: 'oth', date: '2025-01-01' })],
    });
    const out = applyAccountMerge(d, planAccountMerge(d, 'man', 'syn')!);
    expect(out.accounts.map((a) => a.id)).toEqual(['syn', 'oth']);
    expect(out.holdings.map((h) => h.id)).toEqual(['hs']);
    expect(out.snapshots.map((s) => [s.id, s.accountId]).sort()).toEqual([
      ['s1', 'syn'],
      ['s3', 'syn'],
      ['s4', 'oth'],
    ]);
    expect(out.cashFlows.map((f) => f.accountId).sort()).toEqual(['oth', 'syn']);
  });
});

describe('store.mergeAccounts', () => {
  const S = () => useStore.getState();
  beforeEach(() => S().resetAll());

  it('applique la fusion et la persiste dans l’export', () => {
    useStore.setState({
      accounts: [manual, synced],
      holdings: [holding({ accountId: 'man' })],
      snapshots: [
        snapshot({ accountId: 'man', date: '2024-01-01', value: 500 }),
        snapshot({ accountId: 'syn', date: '2026-11-01', value: 900, source: 'sync' }),
      ],
    });
    const plan = S().mergeAccounts('man', 'syn');
    expect(plan?.snapshots).toHaveLength(1);
    expect(S().accounts.map((a) => a.id)).toEqual(['syn']);
    expect(S().holdings).toEqual([]);
    expect(S().snapshots.every((s) => s.accountId === 'syn')).toBe(true);
    expect(S().snapshots.map((s) => s.date).sort()).toEqual(['2024-01-01', '2026-11-01']);
  });

  it('ne change rien pour une paire invalide', () => {
    useStore.setState({ accounts: [manual, synced], snapshots: [snapshot({ accountId: 'man', date: '2024-01-01', value: 1 })] });
    expect(S().mergeAccounts('syn', 'man')).toBeUndefined();
    expect(S().accounts).toHaveLength(2);
    expect(S().snapshots[0].accountId).toBe('man');
  });
});
