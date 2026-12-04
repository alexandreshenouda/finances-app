/** Tests des diagnostics de diversification (`src/lib/diversification.ts`) : répartition
 *  cible, agrégation sectorielle/géographique et seuils de déclenchement des conseils. */
import { describe, expect, it } from 'vitest';
import {
  computeAllocationComparison,
  computeBudgetInsights,
  computeClassificationBreakdown,
  computeInsights,
  targetAllocation,
  type Insight,
} from '@/lib/diversification';
import { formatEur, formatPct, todayKey } from '@/lib/format';
import i18next from '@/lib/i18n';
import {
  DEFAULT_CUSTOM_ALLOCATION,
  sanitizeCustomAllocation,
  type Account,
  type AccountType,
  type BudgetItem,
  type CustomAllocation,
  type Loan,
  type Objective,
  type RiskProfile,
  type Snapshot,
} from '@/lib/types';
import { RATES, account, budgetItem, holding, loan, objective, snapshot } from './factories';

const byType = (entries: Partial<Record<AccountType, number>>) =>
  new Map(Object.entries(entries) as [AccountType, number][]);

const insights = (over: {
  accounts?: Parameters<typeof computeInsights>[0]['accounts'];
  holdings?: Parameters<typeof computeInsights>[0]['holdings'];
  byType?: Map<AccountType, number>;
  totalValue?: number;
  objectives?: Objective[];
  riskProfile?: RiskProfile;
  customAllocation?: CustomAllocation;
} = {}): Insight[] =>
  computeInsights({
    accounts: over.accounts ?? [],
    holdings: over.holdings ?? [],
    snapshots: [],
    byType: over.byType ?? byType({ courant: 20, assurance_vie: 35, pea: 40, crypto: 5 }),
    totalValue: over.totalValue ?? 100,
    rates: RATES,
    objectives: over.objectives ?? [],
    riskProfile: over.riskProfile ?? 'equilibre',
    customAllocation: over.customAllocation,
  });

const ids = (list: Insight[]) => list.map((i) => i.id);
const find = (list: Insight[], id: string) => list.find((i) => i.id === id);

describe('targetAllocation', () => {
  it('renormalise une répartition personnalisée qui ne totalise pas 100', () => {
    const t = targetAllocation('personnalise', { liquidites: 1, fonds_euro_per: 1, actions_marches: 2, crypto: 0 });
    expect(t).toEqual({ liquidites: 0.25, fonds_euro_per: 0.25, actions_marches: 0.5, crypto: 0 });
  });

  it('retombe sur le profil équilibré sans répartition personnalisée valide', () => {
    const equilibre = targetAllocation('equilibre');
    expect(targetAllocation('personnalise')).toEqual(equilibre);
    expect(targetAllocation('personnalise', { liquidites: 0, fonds_euro_per: 0, actions_marches: 0, crypto: 0 })).toEqual(equilibre);
    expect(
      targetAllocation('personnalise', { liquidites: Number.NaN, fonds_euro_per: 50, actions_marches: 50, crypto: 0 })
    ).toEqual(equilibre);
  });

  it('part par défaut de la répartition du profil équilibré', () => {
    expect(targetAllocation('personnalise', DEFAULT_CUSTOM_ALLOCATION)).toEqual(targetAllocation('equilibre'));
  });
});

describe('sanitizeCustomAllocation', () => {
  it('accepte quatre nombres finis ≥ 0 de somme non nulle, refuse le reste', () => {
    expect(sanitizeCustomAllocation({ liquidites: 10, fonds_euro_per: 20, actions_marches: 60, crypto: 10, extra: 1 })).toEqual({
      liquidites: 10,
      fonds_euro_per: 20,
      actions_marches: 60,
      crypto: 10,
    });
    expect(sanitizeCustomAllocation(undefined)).toBeNull();
    expect(sanitizeCustomAllocation('50/50')).toBeNull();
    expect(sanitizeCustomAllocation({ liquidites: 50, fonds_euro_per: 50, actions_marches: 0 })).toBeNull();
    expect(sanitizeCustomAllocation({ liquidites: '50', fonds_euro_per: 50, actions_marches: 0, crypto: 0 })).toBeNull();
    expect(sanitizeCustomAllocation({ liquidites: Infinity, fonds_euro_per: 0, actions_marches: 0, crypto: 0 })).toBeNull();
  });
});

describe('computeAllocationComparison', () => {
  it('range les types de compte dans les quatre poches de référence', () => {
    const cmp = computeAllocationComparison(
      byType({ courant: 10, livret: 10, assurance_vie: 20, per: 10, pea: 30, cto: 10, private_equity: 5, crypto: 5 }),
      'equilibre'
    );
    expect(cmp.modeledTotal).toBe(100);
    expect(cmp.rows.map((r) => r.bucket)).toEqual(['liquidites', 'fonds_euro_per', 'actions_marches', 'crypto']);
    expect(cmp.rows.map((r) => r.actualPct)).toEqual([20, 30, 45, 5]);
  });

  it('exclut l’immobilier et « autre » du modèle, mais les rapporte à part', () => {
    const cmp = computeAllocationComparison(byType({ livret: 50, pea: 50, immobilier: 300, autre: 20 }), 'equilibre');
    expect(cmp.modeledTotal).toBe(100);
    expect(cmp.excludedTotal).toBe(320);
    expect(cmp.rows.map((r) => r.actualPct)).toEqual([50, 0, 50, 0]);
  });

  it('expose les cibles propres à chaque profil de risque', () => {
    const empty = byType({});
    expect(computeAllocationComparison(empty, 'prudent').rows.map((r) => r.targetPct)).toEqual([35, 45, 20, 0]);
    expect(computeAllocationComparison(empty, 'equilibre').rows.map((r) => r.targetPct)).toEqual([20, 35, 40, 5]);
    expect(computeAllocationComparison(empty, 'dynamique').rows.map((r) => r.targetPct)).toEqual([10, 20, 60, 10]);
  });

  it('cumule à 100 % (cibles comme réel)', () => {
    for (const profile of ['prudent', 'equilibre', 'dynamique'] as RiskProfile[]) {
      const cmp = computeAllocationComparison(byType({ livret: 1, pea: 2, crypto: 1, per: 4 }), profile);
      expect(cmp.rows.reduce((s, r) => s + r.targetPct, 0)).toBeCloseTo(100, 10);
      expect(cmp.rows.reduce((s, r) => s + r.actualPct, 0)).toBeCloseTo(100, 10);
    }
  });

  it('prend la répartition personnalisée (en %) pour le profil « personnalisé »', () => {
    const custom = { liquidites: 15, fonds_euro_per: 0, actions_marches: 70, crypto: 15 };
    const cmp = computeAllocationComparison(byType({ livret: 1 }), 'personnalise', custom);
    expect(cmp.rows.map((r) => r.targetPct)).toEqual([15, 0, 70, 15]);
    // Ignorée pour un profil prédéfini.
    expect(computeAllocationComparison(byType({}), 'prudent', custom).rows.map((r) => r.targetPct)).toEqual([35, 45, 20, 0]);
  });

  it('ne divise pas par zéro sur un patrimoine modélisable vide', () => {
    const cmp = computeAllocationComparison(byType({ immobilier: 500 }), 'equilibre');
    expect(cmp.modeledTotal).toBe(0);
    expect(cmp.rows.every((r) => r.actualPct === 0)).toBe(true);
  });
});

describe('computeClassificationBreakdown', () => {
  const acc = account({ id: 'cto', type: 'cto' });

  it('pondère secteurs et pays par la valeur des lignes', () => {
    const holdings = [
      holding({
        accountId: 'cto',
        quantity: 1,
        unitPrice: 6_000,
        sectorWeights: [
          { sector: 'technology', weight: 0.5 },
          { sector: 'financials', weight: 0.5 },
        ],
        countryWeights: [{ country: 'US', weight: 1 }],
      }),
      holding({
        accountId: 'cto',
        quantity: 1,
        unitPrice: 4_000,
        sectorWeights: [{ sector: 'technology', weight: 1 }],
        countryWeights: [{ country: 'FR', weight: 1 }],
      }),
    ];
    const b = computeClassificationBreakdown(holdings, [acc], RATES, byType({ cto: 10_000 }));
    expect(b.classifiablePool).toBe(10_000);
    expect(b.sectorCoverage).toBeCloseTo(1, 10);
    expect(b.topSectors[0]).toEqual({ sector: 'technology', pct: 70 }); // 3 000 + 4 000 sur 10 000
    expect(b.topSectors[1]).toEqual({ sector: 'financials', pct: 30 });
    expect(b.topCountries).toEqual([
      { country: 'US', pct: 60 },
      { country: 'FR', pct: 40 },
    ]);
  });

  it('mesure une couverture partielle quand des lignes ne sont pas classées', () => {
    const holdings = [
      holding({ accountId: 'cto', quantity: 1, unitPrice: 3_000, sectorWeights: [{ sector: 'energy', weight: 1 }] }),
      holding({ accountId: 'cto', quantity: 1, unitPrice: 7_000 }), // non classée
    ];
    const b = computeClassificationBreakdown(holdings, [acc], RATES, byType({ cto: 10_000 }));
    expect(b.sectorCoverage).toBeCloseTo(0.3, 10);
    expect(b.topSectors[0].pct).toBe(100); // 100 % de la part *couverte*
  });

  it('retombe sur le pays unique d’une ligne sans ventilation géographique', () => {
    const holdings = [holding({ accountId: 'cto', quantity: 1, unitPrice: 5_000, country: 'DE' })];
    const b = computeClassificationBreakdown(holdings, [acc], RATES, byType({ cto: 5_000 }));
    expect(b.topCountries).toEqual([{ country: 'DE', pct: 100 }]);
  });

  it('ne garde que les cinq premiers secteurs et pays', () => {
    const sectors = ['technology', 'financials', 'healthcare', 'energy', 'utilities', 'materials'] as const;
    const holdings = sectors.map((sector, idx) =>
      holding({ accountId: 'cto', quantity: 1, unitPrice: 1_000 * (idx + 1), sectorWeights: [{ sector, weight: 1 }] })
    );
    const b = computeClassificationBreakdown(holdings, [acc], RATES, byType({ cto: 21_000 }));
    expect(b.topSectors).toHaveLength(5);
    expect(b.topSectors[0].sector).toBe('materials'); // le plus gros d'abord
  });

  it('applique la quote-part du compte aux valeurs classées', () => {
    const shared = account({ id: 'sci', type: 'cto', ownershipPct: 50 });
    const holdings = [
      holding({ accountId: 'sci', quantity: 1, unitPrice: 10_000, sectorWeights: [{ sector: 'energy', weight: 1 }] }),
    ];
    const b = computeClassificationBreakdown(holdings, [shared], RATES, byType({ cto: 5_000 }));
    expect(b.sectorCoverage).toBeCloseTo(1, 10);
  });

  it('compte les UC classées d’une assurance-vie dans l’encours, pas le fonds euros', () => {
    // Avant : l'encours ignorait l'assurance-vie alors que ses UC classées étaient couvertes
    // → « 146 % des lignes classables couvertes ».
    const av = account({ id: 'av', type: 'assurance_vie' });
    const holdings = [
      holding({ accountId: 'cto', quantity: 1, unitPrice: 4_000, sectorWeights: [{ sector: 'technology', weight: 1 }] }),
      holding({ accountId: 'cto', quantity: 1, unitPrice: 1_000 }), // non classée
      holding({
        accountId: 'av',
        isin: 'IE00B4L5Y983',
        quantity: 1,
        unitPrice: 5_000,
        sectorWeights: [{ sector: 'financials', weight: 1 }],
        countryWeights: [{ country: 'US', weight: 1 }],
      }),
      holding({ accountId: 'av', name: 'Fonds euros', quantity: 1, unitPrice: 20_000 }), // ni ISIN ni classement
    ];
    const b = computeClassificationBreakdown(holdings, [acc, av], RATES, byType({ cto: 5_000, assurance_vie: 25_000 }));
    expect(b.classifiablePool).toBe(5_000 + 5_000);
    expect(b.sectorCoverage).toBeCloseTo(9_000 / 10_000, 10);
    expect(b.geoCoverage).toBeCloseTo(5_000 / 10_000, 10);
  });

  it('compte dans l’encours une UC cotée pas encore classée', () => {
    const per = account({ id: 'per', type: 'per' });
    const holdings = [
      holding({ accountId: 'per', isin: 'LU1681043599', quantity: 1, unitPrice: 3_000 }),
      holding({ accountId: 'per', isin: 'FR0011871128', quantity: 1, unitPrice: 1_000, sectorWeights: [{ sector: 'energy', weight: 1 }] }),
    ];
    const b = computeClassificationBreakdown(holdings, [per], RATES, byType({ per: 4_000 }));
    expect(b.classifiablePool).toBe(4_000);
    expect(b.sectorCoverage).toBeCloseTo(0.25, 10);
  });

  it('ne divise pas par zéro sur un patrimoine non classifiable', () => {
    const b = computeClassificationBreakdown([], [], RATES, byType({ livret: 10_000 }));
    expect(b.classifiablePool).toBe(0);
    expect(b.sectorCoverage).toBe(0);
    expect(b.geoCoverage).toBe(0);
    expect(b.topSectors).toEqual([]);
  });
});

describe('computeInsights — garde-fous', () => {
  it('ne dit rien sur un patrimoine vide', () => {
    expect(insights({ totalValue: 0 })).toEqual([]);
    expect(insights({ totalValue: -100 })).toEqual([]);
  });

  it('renvoie un message positif quand aucune règle ne se déclenche', () => {
    // Une épargne de précaution complète et conforme à la suggestion (3 mois pour des
    // dépenses vitales à 33 % des revenus), sinon les conseils de précaution se déclenchent.
    const precaution = objective({
      category: 'epargne_precaution',
      securityMonths: 3,
      monthlyExpenses: 1_000,
      monthlyIncome: 3_000,
    });
    const list = insights({
      accounts: [account({ id: 'l', type: 'livret', cashBalance: 3_000 })],
      objectives: [precaution],
    });
    expect(ids(list)).toEqual(['balanced']);
  });

  it('suggère de définir une épargne de précaution quand il n’y en a pas', () => {
    expect(find(insights(), 'precaution-missing')?.severity).toBe('info');
  });

  it('trie les alertes avant les informations, elles-mêmes avant les félicitations', () => {
    const list = insights({
      byType: byType({ crypto: 80, livret: 20 }), // concentration + crypto excessive
      totalValue: 100,
    });
    const ranks = list.map((i) => ({ warning: 0, info: 1, positive: 2 })[i.severity]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(ranks[0]).toBe(0);
  });
});

describe('computeInsights — concentration par type de compte', () => {
  it('reste silencieux sous 45 %', () => {
    const list = insights({ byType: byType({ pea: 44, livret: 30, cto: 26 }), totalValue: 100 });
    expect(find(list, 'type-concentration')).toBeUndefined();
  });

  it('informe à partir de 45 % et alerte à partir de 70 %', () => {
    expect(
      find(insights({ byType: byType({ pea: 45, livret: 30, cto: 25 }), totalValue: 100 }), 'type-concentration')?.severity
    ).toBe('info');
    expect(find(insights({ byType: byType({ pea: 70, livret: 30 }), totalValue: 100 }), 'type-concentration')?.severity).toBe(
      'warning'
    );
  });
});

describe('computeInsights — concentration sur une ligne', () => {
  const acc = account({ id: 'cto', type: 'cto' });
  const withLine = (unitPrice: number) =>
    insights({
      accounts: [acc],
      holdings: [holding({ accountId: 'cto', name: 'Une action', quantity: 1, unitPrice })],
      byType: byType({ cto: 100 }),
      totalValue: 100,
    });

  it('reste silencieux sous 18 % du patrimoine', () => {
    expect(find(withLine(17), 'holding-concentration')).toBeUndefined();
  });

  it('informe à 18 % et alerte à 30 %', () => {
    expect(find(withLine(18), 'holding-concentration')?.severity).toBe('info');
    expect(find(withLine(30), 'holding-concentration')?.severity).toBe('warning');
  });
});

describe('computeInsights — exposition crypto et illiquidité', () => {
  it('signale la crypto à partir de 10 %, alerte à 20 %', () => {
    expect(find(insights({ byType: byType({ crypto: 9, livret: 91 }), totalValue: 100 }), 'crypto-exposure')).toBeUndefined();
    expect(find(insights({ byType: byType({ crypto: 10, livret: 90 }), totalValue: 100 }), 'crypto-exposure')?.severity).toBe(
      'info'
    );
    expect(find(insights({ byType: byType({ crypto: 25, livret: 75 }), totalValue: 100 }), 'crypto-exposure')?.severity).toBe(
      'warning'
    );
  });

  it('signale l’illiquidité (immobilier + PER) à partir de 65 %, alerte à 80 %', () => {
    expect(
      find(insights({ byType: byType({ immobilier: 60, per: 4, livret: 36 }), totalValue: 100 }), 'illiquid-exposure')
    ).toBeUndefined();
    expect(
      find(insights({ byType: byType({ immobilier: 60, per: 5, livret: 35 }), totalValue: 100 }), 'illiquid-exposure')
        ?.severity
    ).toBe('info');
    expect(
      find(insights({ byType: byType({ immobilier: 85, livret: 15 }), totalValue: 100 }), 'illiquid-exposure')?.severity
    ).toBe('warning');
  });
});

describe('computeInsights — exposition devise', () => {
  const acc = account({ id: 'cto', type: 'cto' });
  const withUsd = (eurValue: number) =>
    insights({
      accounts: [acc],
      holdings: [holding({ accountId: 'cto', quantity: 1, unitPrice: eurValue / 0.8, currency: 'USD' })],
      byType: byType({ cto: 100 }),
      totalValue: 100,
    });

  it('ignore une exposition devise marginale', () => {
    expect(find(withUsd(14), 'currency-exposure')).toBeUndefined();
  });

  it('informe à 15 % et alerte à 30 % du patrimoine', () => {
    expect(find(withUsd(15), 'currency-exposure')?.severity).toBe('info');
    expect(find(withUsd(35), 'currency-exposure')?.severity).toBe('warning');
  });

  it('ne compte pas les lignes en euros', () => {
    const list = insights({
      accounts: [acc],
      holdings: [holding({ accountId: 'cto', quantity: 1, unitPrice: 90 })],
      byType: byType({ cto: 100 }),
      totalValue: 100,
    });
    expect(find(list, 'currency-exposure')).toBeUndefined();
  });
});

describe('computeInsights — matelas de précaution', () => {
  const precaution = objective({ category: 'epargne_precaution', securityMonths: 6, monthlyExpenses: 2_000 });

  const withCash = (amount: number) =>
    insights({
      accounts: [account({ id: 'l', type: 'livret', cashBalance: amount })],
      byType: byType({ livret: amount }),
      totalValue: amount,
      objectives: [precaution],
    });

  it('alerte quand le matelas couvre moins de la moitié de la cible', () => {
    expect(find(withCash(5_000), 'cash-cushion-low')?.severity).toBe('warning');
  });

  it('ne dit rien dans la zone raisonnable', () => {
    const list = withCash(12_000);
    expect(find(list, 'cash-cushion-low')).toBeUndefined();
    expect(find(list, 'cash-cushion-high')).toBeUndefined();
  });

  it('informe quand le matelas dépasse le double de la cible', () => {
    expect(find(withCash(30_000), 'cash-cushion-high')?.severity).toBe('info');
  });

  it('reste muet sans objectif de précaution défini', () => {
    const list = insights({
      accounts: [account({ id: 'l', type: 'livret', cashBalance: 5_000 })],
      byType: byType({ livret: 5_000 }),
      totalValue: 5_000,
    });
    expect(find(list, 'cash-cushion-low')).toBeUndefined();
  });
});

describe('computeInsights — épargne de précaution vs suggestion', () => {
  const run = (o: Partial<Objective>, cash = 0) =>
    insights({
      accounts: [account({ id: 'l', type: 'livret', cashBalance: cash })],
      byType: byType({ livret: cash, pea: 50_000 }),
      totalValue: cash + 50_000,
      objectives: [objective({ category: 'epargne_precaution', ...o })],
    });

  it('invite à renseigner les revenus quand ils manquent', () => {
    const list = run({ securityMonths: 3, monthlyExpenses: 2_000 }, 6_000);
    expect(find(list, 'precaution-income-missing')?.severity).toBe('info');
    expect(find(list, 'precaution-target-low')).toBeUndefined();
  });

  it('signale une cible inférieure à la suggestion, en alerte à partir de 2 mois d’écart', () => {
    // 2 100 / 3 000 = 70 % → 5 mois suggérés.
    const info = find(run({ securityMonths: 4, monthlyExpenses: 2_100, monthlyIncome: 3_000 }), 'precaution-target-low');
    expect(info?.severity).toBe('info');
    expect(info?.params).toMatchObject({ months: 4, suggested: 5 });

    const warn = find(run({ securityMonths: 3, monthlyExpenses: 2_100, monthlyIncome: 3_000 }), 'precaution-target-low');
    expect(warn?.severity).toBe('warning');
  });

  it('signale une cible très au-delà de la suggestion', () => {
    // 1 000 / 4 000 = 25 % → 3 mois suggérés ; 7 mois = 3 + 4 > seuil de 3 mois d’excès.
    expect(find(run({ securityMonths: 7, monthlyExpenses: 1_000, monthlyIncome: 4_000 }), 'precaution-target-high')).toBeDefined();
    expect(find(run({ securityMonths: 6, monthlyExpenses: 1_000, monthlyIncome: 4_000 }), 'precaution-target-high')).toBeUndefined();
  });

  it('alerte sur un budget où les dépenses vitales dépassent les revenus', () => {
    const list = run({ securityMonths: 6, monthlyExpenses: 2_500, monthlyIncome: 2_000 }, 15_000);
    expect(find(list, 'precaution-budget-deficit')?.severity).toBe('warning');
    expect(find(list, 'precaution-target-low')).toBeUndefined(); // 6 mois = suggestion
  });

  it('propose un plan de constitution chiffré quand la marge est connue', () => {
    // Cible 3 × 1 000 = 3 000 €, 2 000 € en place → 1 000 € manquants (66,7 % : « en cours »).
    // Marge = 3 000 − 1 000 = 2 000 €/mois, la moitié = 1 000 €/mois → 1 mois.
    const c = find(run({ securityMonths: 3, monthlyExpenses: 1_000, monthlyIncome: 3_000 }, 2_000), 'cash-cushion-building');
    expect(c?.severity).toBe('info');
    expect(c?.actionKey).toBe('diversification.cash_cushion_plan_action');

    // Sans revenus : pas de plan chiffré, conseil générique.
    const g = find(run({ securityMonths: 3, monthlyExpenses: 1_000 }, 2_000), 'cash-cushion-building');
    expect(g?.actionKey).toBe('diversification.cash_cushion_building_action');
  });
});

describe('computeInsights — trésorerie dormante', () => {
  it('se déclenche au-delà du seuil « 2 mois de dépenses », plancher 3 000 €', () => {
    const withCourant = (amount: number, objectives?: Objective[]) =>
      insights({
        accounts: [account({ id: 'c', type: 'courant', cashBalance: amount })],
        byType: byType({ courant: amount }),
        totalValue: amount,
        objectives,
      });

    expect(find(withCourant(3_000), 'idle-cash')).toBeUndefined(); // plancher, non dépassé
    expect(find(withCourant(4_000), 'idle-cash')?.severity).toBe('info');
    expect(find(withCourant(10_000), 'idle-cash')?.severity).toBe('warning'); // > 2,5 × seuil

    // Avec des dépenses mensuelles déclarées, le seuil suit le train de vie.
    const gros = [objective({ category: 'epargne_precaution', securityMonths: 6, monthlyExpenses: 4_000 })];
    expect(find(withCourant(7_000, gros), 'idle-cash')).toBeUndefined(); // seuil = 8 000 €

    // Le salaire transite par le compte courant : un mois de revenus y reste normal.
    const salaire = [
      objective({ category: 'epargne_precaution', securityMonths: 3, monthlyExpenses: 1_000, monthlyIncome: 5_000 }),
    ];
    expect(find(withCourant(4_500, salaire), 'idle-cash')).toBeUndefined(); // seuil = 5 000 €
    expect(find(withCourant(5_500, salaire), 'idle-cash')).toBeDefined();
  });
});

describe('computeInsights — audit des frais', () => {
  it('additionne frais de ligne et frais d’enveloppe', () => {
    const acc = account({ id: 'av', type: 'assurance_vie', openingDate: '2000-01-01', fees: { managementPct: 0.8 } });
    const list = insights({
      accounts: [acc],
      holdings: [holding({ accountId: 'av', quantity: 1, unitPrice: 10_000, feesPct: 0.6 })],
      byType: byType({ assurance_vie: 10_000 }),
      totalValue: 10_000,
    });
    const fees = find(list, 'portfolio-fees');
    expect(fees).toBeDefined();
    expect(fees?.severity).toBe('warning'); // 1,4 % pondéré ≥ 1,3 %
  });

  it('ne dit rien sur un portefeuille peu chargé', () => {
    const acc = account({ id: 'cto', type: 'cto' });
    const list = insights({
      accounts: [acc],
      holdings: [holding({ accountId: 'cto', quantity: 1, unitPrice: 10_000, feesPct: 0.2 })],
      byType: byType({ cto: 10_000 }),
      totalValue: 10_000,
    });
    expect(find(list, 'portfolio-fees')).toBeUndefined();
  });

  it('épingle une ligne chère même si la moyenne reste basse', () => {
    const acc = account({ id: 'cto', type: 'cto' });
    const list = insights({
      accounts: [acc],
      holdings: [
        holding({ accountId: 'cto', name: 'Fonds actif', quantity: 1, unitPrice: 1_000, feesPct: 2 }),
        holding({ accountId: 'cto', name: 'ETF', quantity: 1, unitPrice: 99_000, feesPct: 0.1 }),
      ],
      byType: byType({ cto: 100_000 }),
      totalValue: 100_000,
    });
    const fees = find(list, 'portfolio-fees');
    expect(fees?.severity).toBe('info');
    expect(fees?.params?.expensiveName).toBe('Fonds actif');
  });
});

describe('computeInsights — doublons par transparence (look-through)', () => {
  it('détecte une même société portée par deux fonds différents', () => {
    const acc = account({ id: 'cto', type: 'cto' });
    const apple = { isin: 'US0378331005', name: 'Apple', weight: 0.1 };
    const list = insights({
      accounts: [acc],
      holdings: [
        holding({ accountId: 'cto', name: 'ETF Monde', quantity: 1, unitPrice: 5_000, topHoldings: [apple] }),
        holding({ accountId: 'cto', name: 'ETF S&P 500', quantity: 1, unitPrice: 5_000, topHoldings: [apple] }),
      ],
      byType: byType({ cto: 10_000 }),
      totalValue: 10_000,
    });
    const overlap = list.find((i) => i.category === 'overlap');
    expect(overlap).toBeDefined();
    expect(overlap?.params?.company).toBe('Apple');
    expect(overlap?.params?.count).toBe(2);
  });

  it('ne signale rien quand la société n’est présente que dans un fonds', () => {
    const acc = account({ id: 'cto', type: 'cto' });
    const list = insights({
      accounts: [acc],
      holdings: [
        holding({
          accountId: 'cto',
          name: 'ETF Monde',
          quantity: 1,
          unitPrice: 10_000,
          topHoldings: [{ isin: 'US0378331005', name: 'Apple', weight: 0.1 }],
        }),
      ],
      byType: byType({ cto: 10_000 }),
      totalValue: 10_000,
    });
    expect(list.find((i) => i.category === 'overlap')).toBeUndefined();
  });
});

describe('computeInsights — concentration sectorielle et géographique', () => {
  const acc = account({ id: 'cto', type: 'cto' });

  it('alerte sur un secteur dominant une fois la couverture suffisante', () => {
    const list = insights({
      accounts: [acc],
      holdings: [
        holding({ accountId: 'cto', quantity: 1, unitPrice: 6_000, sectorWeights: [{ sector: 'technology', weight: 1 }] }),
        holding({ accountId: 'cto', quantity: 1, unitPrice: 4_000, sectorWeights: [{ sector: 'financials', weight: 1 }] }),
      ],
      byType: byType({ cto: 10_000 }),
      totalValue: 10_000,
    });
    expect(find(list, 'sector-concentration')?.severity).toBe('warning'); // 60 % ≥ 55 %
  });

  it('se tait tant que moins de 30 % du portefeuille est classé', () => {
    const list = insights({
      accounts: [acc],
      holdings: [
        holding({ accountId: 'cto', quantity: 1, unitPrice: 2_000, sectorWeights: [{ sector: 'technology', weight: 1 }] }),
      ],
      byType: byType({ cto: 10_000 }),
      totalValue: 10_000,
    });
    expect(find(list, 'sector-concentration')).toBeUndefined();
  });

  it('alerte sur un pays dominant, en ignorant la poche « autre »', () => {
    const list = insights({
      accounts: [acc],
      holdings: [
        holding({
          accountId: 'cto',
          quantity: 1,
          unitPrice: 10_000,
          countryWeights: [
            { country: 'US', weight: 0.7 },
            { country: 'autre', weight: 0.3 },
          ],
        }),
      ],
      byType: byType({ cto: 10_000 }),
      totalValue: 10_000,
    });
    const geo = find(list, 'geo-concentration');
    expect(geo?.severity).toBe('warning'); // 70 % ≥ 60 %
  });
});

describe('computeInsights — écart à la répartition cible', () => {
  it('reste silencieux sous 8 points d’écart', () => {
    const list = insights({ byType: byType({ courant: 25, assurance_vie: 33, pea: 37, crypto: 5 }), totalValue: 100 });
    expect(find(list, 'allocation-gap')).toBeUndefined();
  });

  it('informe à partir de 8 points et alerte à partir de 15', () => {
    const info = insights({ byType: byType({ courant: 28, assurance_vie: 35, pea: 32, crypto: 5 }), totalValue: 100 });
    expect(find(info, 'allocation-gap')?.severity).toBe('info');

    const warning = insights({ byType: byType({ courant: 60, assurance_vie: 20, pea: 20 }), totalValue: 100 });
    expect(find(warning, 'allocation-gap')?.severity).toBe('warning');
  });

  it('dépend du profil de risque choisi', () => {
    const allocation = byType({ courant: 10, assurance_vie: 20, pea: 60, crypto: 10 });
    expect(find(insights({ byType: allocation, totalValue: 100, riskProfile: 'dynamique' }), 'allocation-gap')).toBeUndefined();
    expect(find(insights({ byType: allocation, totalValue: 100, riskProfile: 'prudent' }), 'allocation-gap')?.severity).toBe(
      'warning'
    );
  });

  it('mesure l’écart à la répartition personnalisée', () => {
    const allocation = byType({ courant: 10, assurance_vie: 20, pea: 60, crypto: 10 });
    const same = { liquidites: 10, fonds_euro_per: 20, actions_marches: 60, crypto: 10 };
    expect(find(insights({ byType: allocation, riskProfile: 'personnalise', customAllocation: same }), 'allocation-gap')).toBeUndefined();

    const gap = find(
      insights({
        byType: allocation,
        riskProfile: 'personnalise',
        customAllocation: { liquidites: 20, fonds_euro_per: 30, actions_marches: 20, crypto: 30 },
      }),
      'allocation-gap'
    );
    expect(gap?.severity).toBe('warning');
    expect(gap?.params).toMatchObject({ targetPct: formatPct(20), actualPct: formatPct(60) });
  });
});

describe('computeInsights — antériorité fiscale PEA / assurance-vie', () => {
  const recent = new Date();
  const isoYearsAgo = (years: number) =>
    `${recent.getFullYear() - years}-${String(recent.getMonth() + 1).padStart(2, '0')}-01`;

  it('décompte les 5 ans du PEA puis félicite une fois la maturité atteinte', () => {
    const jeune = account({ id: 'pea1', name: 'PEA', type: 'pea', openingDate: isoYearsAgo(2), cashBalance: 1_000 });
    const mur = account({ id: 'pea2', name: 'PEA', type: 'pea', openingDate: isoYearsAgo(9), cashBalance: 1_000 });

    const listJeune = insights({ accounts: [jeune], byType: byType({ pea: 1_000 }), totalValue: 1_000 });
    expect(find(listJeune, 'pea-under-5-pea1')?.severity).toBe('info');

    const listMur = insights({ accounts: [mur], byType: byType({ pea: 1_000 }), totalValue: 1_000 });
    expect(find(listMur, 'pea-mature-pea2')?.severity).toBe('positive');
  });

  it('réclame la date d’ouverture quand elle manque', () => {
    const sansDate = account({ id: 'pea3', name: 'PEA', type: 'pea', cashBalance: 1_000 });
    expect(find(insights({ accounts: [sansDate], byType: byType({ pea: 1_000 }), totalValue: 1_000 }), 'pea-no-date-pea3'))
      .toBeDefined();
  });

  it('signale l’approche du plafond de versements du PEA', () => {
    const plein = account({ id: 'pea4', name: 'PEA', type: 'pea', openingDate: isoYearsAgo(9), cashBalance: 140_000 });
    expect(find(insights({ accounts: [plein], byType: byType({ pea: 140_000 }), totalValue: 140_000 }), 'pea-ceiling-pea4'))
      .toBeDefined();
  });

  it('juge le plafond sur les versements cumulés quand ils sont connus, pas sur la valorisation', () => {
    const base = { name: 'PEA', type: 'pea' as const, openingDate: isoYearsAgo(9) };
    const ceilingOf = (id: string, over: object, value: number) =>
      find(insights({ accounts: [account({ id, ...base, cashBalance: value, ...over })], byType: byType({ pea: value }), totalValue: value }), `pea-ceiling-${id}`);

    // Plan valorisé 200 k€ grâce aux gains, mais seulement 60 k€ versés : pas d'alerte.
    expect(ceilingOf('p1', { peaDeposits: 60_000 }, 200_000)).toBeUndefined();
    // 90 % du plafond versé : alerte avec le reliquat.
    const proche = ceilingOf('p2', { peaDeposits: 135_000 }, 100_000);
    expect(proche?.observationKey).toBe('diversification.pea_ceiling_deposits_obs');
    expect(proche?.params).toMatchObject({ pct: expect.stringMatching(/^90/) });
    // Plafond atteint (plafond remonté par le connecteur).
    const plein = ceilingOf('p3', { peaDeposits: 150_000, peaCeiling: 150_000 }, 100_000);
    expect(plein?.observationKey).toBe('diversification.pea_ceiling_reached_obs');
  });

  it('suggère un PEA à qui n’a qu’un CTO significatif', () => {
    const cto = account({ id: 'cto', name: 'CTO', type: 'cto', cashBalance: 5_000 });
    expect(find(insights({ accounts: [cto], byType: byType({ cto: 5_000 }), totalValue: 5_000 }), 'pea-missing')).toBeDefined();
  });

  it('décompte les 8 ans de l’assurance-vie', () => {
    const jeune = account({ id: 'av1', name: 'AV', type: 'assurance_vie', openingDate: isoYearsAgo(3), cashBalance: 1_000 });
    const mur = account({ id: 'av2', name: 'AV', type: 'assurance_vie', openingDate: isoYearsAgo(10), cashBalance: 1_000 });
    expect(find(insights({ accounts: [jeune], byType: byType({ assurance_vie: 1_000 }), totalValue: 1_000 }), 'av-under-8-av1'))
      .toBeDefined();
    expect(
      find(insights({ accounts: [mur], byType: byType({ assurance_vie: 1_000 }), totalValue: 1_000 }), 'av-mature-av2')
        ?.severity
    ).toBe('positive');
  });

  it('alerte sur les frais d’enveloppe élevés d’une assurance-vie', () => {
    const chere = account({
      id: 'av3',
      name: 'AV',
      type: 'assurance_vie',
      openingDate: isoYearsAgo(10),
      cashBalance: 1_000,
      fees: { managementPct: 1.2 },
    });
    expect(
      find(insights({ accounts: [chere], byType: byType({ assurance_vie: 1_000 }), totalValue: 1_000 }), 'av-high-fees-av3')
        ?.severity
    ).toBe('warning');
  });
});

describe('computeInsights — adéquation horizon / risque', () => {
  it('alerte quand un projet court terme repose sur des actifs volatils', () => {
    const projet = objective({ id: 'o1', category: 'projet_court_terme', name: 'Apport', targetAmount: 30_000 });
    const list = insights({
      byType: byType({ livret: 10_000, pea: 90_000 }),
      totalValue: 100_000,
      objectives: [projet],
    });
    expect(find(list, 'horizon-short-o1')?.severity).toBe('warning');
  });

  it('ne dit rien si les liquidités couvrent déjà le projet', () => {
    const projet = objective({ id: 'o2', category: 'projet_court_terme', targetAmount: 10_000 });
    const list = insights({
      byType: byType({ livret: 50_000, pea: 50_000 }),
      totalValue: 100_000,
      objectives: [projet],
    });
    expect(find(list, 'horizon-short-o2')).toBeUndefined();
  });

  it('signale un projet long terme laissé quasi intégralement en liquidités', () => {
    const projet = objective({ id: 'o3', category: 'projet_long_terme', targetAmount: 200_000 });
    const list = insights({
      byType: byType({ livret: 95_000, pea: 5_000 }),
      totalValue: 100_000,
      objectives: [projet],
    });
    expect(find(list, 'horizon-long-inflation')?.severity).toBe('info');
  });
});

describe('computeBudgetInsights — conseils budget', () => {
  const TODAY = '2024-07-01';
  const base = {
    loans: [] as Loan[],
    includeLoans: true,
    accounts: [] as Account[],
    holdings: [],
    snapshots: [] as Snapshot[],
    rates: RATES,
    objectives: [] as Objective[],
    today: TODAY,
  };
  const income = (amount: number) => budgetItem({ kind: 'income', amount, category: 'salaire' });
  const vital = (amount: number) => budgetItem({ amount, category: 'logement', essential: true });
  const wants = (amount: number) => budgetItem({ amount, category: 'loisirs' });
  const saving = (amount: number) => budgetItem({ kind: 'saving', amount, category: 'versement_epargne' });
  const run = (budgetItems: BudgetItem[], over: Partial<typeof base> = {}) =>
    computeBudgetInsights({ ...base, ...over, budgetItems });
  const byId = (list: Insight[], id: string) => list.find((i) => i.id === id);

  it('invite à compléter un budget vide, sans revenus ou sans dépenses', () => {
    for (const items of [[], [income(3000)], [vital(900)]]) {
      const res = run(items);
      expect(res.map((i) => i.id)).toEqual(['budget-missing']);
      expect(res[0]).toMatchObject({ severity: 'info', category: 'budget' });
    }
  });

  it('signale un budget déficitaire, sans y ajouter les alertes de ratio', () => {
    const res = run([income(2000), vital(1800), wants(500)]);
    expect(byId(res, 'budget-deficit')).toMatchObject({
      severity: 'warning',
      params: { income: formatEur(2000), expenses: formatEur(2300), gap: formatEur(300) },
    });
    expect(byId(res, 'budget-savings-rate-low')).toBeUndefined();
    expect(byId(res, 'budget-essential-heavy')).toBeUndefined();
  });

  it('qualifie le taux d’épargne : alerte sous 5 %, info sous 10 %, positif dès 20 %', () => {
    expect(byId(run([income(2000), vital(1920)]), 'budget-savings-rate-low')?.severity).toBe('warning'); // 4 %
    expect(byId(run([income(2000), vital(1840)]), 'budget-savings-rate-low')?.severity).toBe('info'); // 8 %
    const neutral = run([income(2000), vital(900), wants(800)]); // 15 %
    expect(byId(neutral, 'budget-savings-rate-low')).toBeUndefined();
    expect(byId(neutral, 'budget-savings-rate-good')).toBeUndefined();
    expect(byId(run([income(2000), vital(900), wants(700)]), 'budget-savings-rate-good')).toMatchObject({
      severity: 'positive',
      params: { pct: formatPct(20), capacity: formatEur(400) },
    });
  });

  it('signale des dépenses vitales lourdes (info dès 60 %, alerte dès 70 %)', () => {
    expect(byId(run([income(2000), vital(1100)]), 'budget-essential-heavy')).toBeUndefined(); // 55 %
    expect(byId(run([income(2000), vital(1300)]), 'budget-essential-heavy')?.severity).toBe('info'); // 65 %
    expect(byId(run([income(2000), vital(1500)]), 'budget-essential-heavy')).toMatchObject({
      severity: 'warning',
      params: { pct: formatPct(75), amount: formatEur(1500) },
    });
  });

  it('signale des dépenses non vitales au-delà de 35 % des revenus', () => {
    expect(byId(run([income(2000), vital(500), wants(700)]), 'budget-wants-heavy')).toBeUndefined(); // 35 %
    expect(byId(run([income(2000), vital(500), wants(800)]), 'budget-wants-heavy')?.params).toEqual({
      pct: formatPct(40),
      amount: formatEur(800),
    });
  });

  it('calcule le taux d’effort à partir des mensualités de prêts (info dès 30 %, alerte dès 35 %)', () => {
    // Prêt à taux zéro : mensualité = capital / durée, sans dépendre du moteur d'amortissement.
    const zeroRate = (monthly: number) =>
      loan({ principal: monthly * 120, annualRate: 0, termMonths: 120, startDate: '2024-01-01' });
    const items = [income(3000), vital(300)];
    expect(byId(run(items, { loans: [zeroRate(800)] }), 'budget-debt-ratio')).toBeUndefined(); // 26,7 %
    expect(byId(run(items, { loans: [zeroRate(960)] }), 'budget-debt-ratio')?.severity).toBe('info'); // 32 %
    expect(byId(run(items, { loans: [zeroRate(1200)] }), 'budget-debt-ratio')).toMatchObject({
      severity: 'warning',
      params: { pct: formatPct(40), amount: formatEur(1200) },
    });
    // Option désactivée : les prêts ne pèsent plus sur le budget.
    expect(byId(run(items, { loans: [zeroRate(1200)], includeLoans: false }), 'budget-debt-ratio')).toBeUndefined();
  });

  it('compare l’épargne programmée à la capacité', () => {
    const over = run([income(2000), vital(1500), saving(700)]);
    expect(byId(over, 'budget-overcommitted')).toMatchObject({
      severity: 'warning',
      params: { planned: formatEur(700), capacity: formatEur(500), gap: formatEur(200) },
    });
    expect(byId(over, 'budget-unallocated')).toBeUndefined();

    // 500 € de capacité, 100 € programmés : 400 € (80 %) non affectés.
    expect(byId(run([income(2000), vital(1500), saving(100)]), 'budget-unallocated')?.params).toEqual({
      amount: formatEur(400),
      pct: formatPct(80),
    });
    // 300 € programmés : il ne reste que 40 % non affectés, sous le seuil de 50 %.
    expect(byId(run([income(2000), vital(1500), saving(300)]), 'budget-unallocated')).toBeUndefined();
    // Petite capacité : sous le plancher de 100 €, rien à signaler.
    expect(byId(run([income(2000), vital(1920)]), 'budget-unallocated')).toBeUndefined();
  });

  it('compare la capacité à l’épargne constatée sur 6 mois', () => {
    const acc = account({ type: 'livret' });
    const items = [income(2000), vital(1000)]; // capacité 1 000 €/mois
    // Fenêtre 2024-01-01 → 2024-07-01 : 182 jours.
    const months = 182 / (365.25 / 12);
    const history = (monthly: number): Snapshot[] => [
      snapshot({ accountId: acc.id, date: '2024-01-01', value: 10_000 }),
      snapshot({ accountId: acc.id, date: '2024-07-01', value: 10_000 + monthly * months }),
    ];
    const at = (monthly: number) =>
      byId(run(items, { accounts: [acc], snapshots: history(monthly) }), 'budget-actual-below');

    expect(at(950)).toBeUndefined(); // dans la tolérance de 10 %
    expect(at(1400)).toBeUndefined(); // au-dessus : pas un conseil
    expect(at(800)?.severity).toBe('info');
    expect(at(600)).toMatchObject({
      severity: 'warning',
      params: { capacity: formatEur(1000), actual: formatEur(600), gap: formatEur(400) },
    });
    // Sans historique suffisant, pas de comparaison.
    expect(byId(run(items, { accounts: [acc] }), 'budget-actual-below')).toBeUndefined();
  });

  it('signale des objectifs datés plus exigeants que la capacité d’épargne', () => {
    const acc = account({ type: 'livret', cashBalance: 0 });
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + 10);
    const goal = (targetAmount: number) =>
      objective({ category: 'projet_court_terme', targetAmount, deadline: todayKey(d) });
    const items = [income(2000), vital(1500)]; // capacité 500 €/mois

    expect(byId(run(items, { accounts: [acc], objectives: [goal(4000)] }), 'budget-objectives-gap')).toBeUndefined();
    expect(byId(run(items, { accounts: [acc], objectives: [goal(8000)] }), 'budget-objectives-gap')).toMatchObject({
      severity: 'warning',
      params: { effort: formatEur(800), capacity: formatEur(500), gap: formatEur(300) },
    });
    // Budget déficitaire : la capacité retenue est plancher à 0.
    const deficit = run([income(1000), vital(1200)], { accounts: [acc], objectives: [goal(8000)] });
    expect(byId(deficit, 'budget-objectives-gap')?.params).toMatchObject({ capacity: formatEur(0), gap: formatEur(800) });
  });

  it('détecte une épargne de précaution fondée sur des dépenses vitales différentes du budget', () => {
    const precaution = (monthlyExpenses: number) =>
      objective({ category: 'epargne_precaution', securityMonths: 3, monthlyExpenses });
    const items = [income(3000), vital(1000)];
    expect(byId(run(items, { objectives: [precaution(1100)] }), 'budget-precaution-mismatch')).toBeUndefined();
    expect(byId(run(items, { objectives: [precaution(1500)] }), 'budget-precaution-mismatch')?.params).toEqual({
      declared: formatEur(1500),
      essential: formatEur(1000),
    });
    expect(byId(run(items, { objectives: [precaution(700)] }), 'budget-precaution-mismatch')).toBeDefined();
  });

  it('chaque conseil pointe vers des textes existants', () => {
    const acc = account({ type: 'livret' });
    const all = [
      ...run([]),
      ...run([income(2000), vital(1800), wants(500)]),
      ...run([income(2000), vital(1500), wants(420)]),
      ...run([income(2000), vital(900), wants(700)]),
      ...run([income(2000), vital(1500), saving(700)]),
      ...run([income(3000), vital(300)], {
        loans: [loan({ principal: 144_000, annualRate: 0, termMonths: 120, startDate: '2024-01-01' })],
      }),
      ...run([income(2000), vital(1000), wants(750)], {
        accounts: [acc],
        snapshots: [
          snapshot({ accountId: acc.id, date: '2024-01-01', value: 1000 }),
          snapshot({ accountId: acc.id, date: '2024-07-01', value: 1000 }),
        ],
        objectives: [
          objective({ category: 'epargne_precaution', securityMonths: 3, monthlyExpenses: 3000 }),
          objective({ category: 'projet_court_terme', targetAmount: 9_000_000, deadline: '2999-01-01' }),
        ],
      }),
    ];
    const ids = new Set(all.map((i) => i.id));
    expect(ids.size).toBe(12);
    for (const i of all) {
      for (const key of [i.titleKey, i.observationKey, i.whyKey!, i.actionKey!]) {
        expect(i18next.exists(key), key).toBe(true);
      }
      expect(i18next.exists(`diversification.category_${i.category}`)).toBe(true);
    }
  });
});

describe('computeInsights — intégration du budget', () => {
  const acc = account({ type: 'livret', cashBalance: 5000 });
  const input = {
    accounts: [acc],
    holdings: [],
    snapshots: [],
    byType: new Map<AccountType, number>([['livret', 5000]]),
    totalValue: 5000,
    rates: RATES,
    objectives: [],
    riskProfile: 'equilibre' as const,
  };
  const deficit = [
    budgetItem({ kind: 'income', amount: 1000, category: 'salaire' }),
    budgetItem({ amount: 1500, category: 'logement', essential: true }),
  ];

  it('n’émet aucun conseil budget quand le budget n’est pas fourni', () => {
    expect(computeInsights(input).some((i) => i.category === 'budget')).toBe(false);
  });

  it('mêle les conseils budget aux autres, triés par sévérité', () => {
    const res = computeInsights({ ...input, budget: { items: deficit, loans: [], includeLoans: true } });
    expect(res.some((i) => i.id === 'budget-deficit')).toBe(true);
    expect(res.some((i) => i.category !== 'budget')).toBe(true);
    const ranks = res.map((i) => ['warning', 'info', 'positive'].indexOf(i.severity));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    // Budget vide mais patrimoine saisi : invitation à le compléter.
    const empty = computeInsights({ ...input, budget: { items: [], loans: [], includeLoans: true } });
    expect(empty.some((i) => i.id === 'budget-missing')).toBe(true);
  });

  it('sans patrimoine, ne garde que les conseils d’un budget déjà saisi', () => {
    const noWealth = { ...input, accounts: [], byType: new Map<AccountType, number>(), totalValue: 0 };
    expect(computeInsights({ ...noWealth, budget: { items: [], loans: [], includeLoans: true } })).toEqual([]);
    const res = computeInsights({ ...noWealth, budget: { items: deficit, loans: [], includeLoans: true } });
    expect(res.map((i) => i.id)).toEqual(['budget-deficit']);
  });
});
