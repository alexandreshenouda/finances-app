/** Diagramme de flux du budget : graphe équilibré, mise en page, mise en évidence. */
import { describe, expect, it } from 'vitest';
import { budgetLines, type BudgetLine } from '@/lib/budget';
import {
  budgetFlow,
  flowConnected,
  FLOW_BUDGET_ID,
  layoutFlow,
  linkPath,
  type BudgetFlow,
  type FlowLayoutOptions,
} from '@/lib/budgetFlow';
import { budgetItem } from './factories';

const LINES: BudgetLine[] = budgetLines([
  budgetItem({ id: 'sal', kind: 'income', category: 'salaire', label: 'Salaire', amount: 3000 }),
  budgetItem({ id: 'sal2', kind: 'income', category: 'salaire', label: 'Prime', amount: 1200, frequency: 'yearly' }),
  budgetItem({ id: 'loc', kind: 'income', category: 'locatif', label: 'Loyer perçu', amount: 600 }),
  budgetItem({ id: 'loyer', category: 'logement', label: 'Loyer', amount: 1000, essential: true }),
  budgetItem({ id: 'edf', category: 'energie', label: 'EDF', amount: 300, frequency: 'quarterly', essential: true }),
  budgetItem({ id: 'cine', category: 'loisirs', label: 'Cinéma', amount: 50 }),
  budgetItem({ id: 'resto', category: 'loisirs', label: 'Restaurants', amount: 150 }),
  budgetItem({ id: 'liv', kind: 'saving', category: 'versement_epargne', label: 'Livret A', amount: 500 }),
]);

const income = 3000 + 1200 / 12 + 600;
const outflows = 1000 + 300 / 3 + 50 + 150 + 500;

/** Conservation : chaque nœud reçoit et redistribue exactement sa valeur. */
function expectBalanced(flow: BudgetFlow) {
  for (const n of flow.nodes) {
    const inSum = flow.links.filter((l) => l.target === n.id).reduce((a, l) => a + l.value, 0);
    const outSum = flow.links.filter((l) => l.source === n.id).reduce((a, l) => a + l.value, 0);
    if (n.column > 0) expect(inSum).toBeCloseTo(n.value, 9);
    if (outSum > 0) expect(outSum).toBeCloseTo(n.value, 9);
  }
}

describe('budgetFlow', () => {
  it('par catégorie : revenus regroupés, familles, catégories de dépenses et reliquat non affecté', () => {
    const flow = budgetFlow(LINES, 'categories');
    expect(flow.columns).toBe(4);
    expect(flow.income).toBeCloseTo(income, 9);
    expect(flow.total).toBeCloseTo(income, 9);
    const byId = new Map(flow.nodes.map((n) => [n.id, n]));
    expect(byId.get('in:salaire')!.value).toBeCloseTo(3100, 9);
    expect(byId.get('in:locatif')!.value).toBe(600);
    expect(byId.get('essential')!.value).toBeCloseTo(1100, 9);
    expect(byId.get('discretionary')!.value).toBe(200);
    expect(byId.get('discretionary:loisirs')!.value).toBe(200);
    expect(byId.get('saving:versement_epargne')!.value).toBe(500);
    expect(byId.get('unallocated')!.value).toBeCloseTo(income - outflows, 9);
    expect(byId.has('deficit')).toBe(false);
    expect(flow.nodes.some((n) => n.level === 'line')).toBe(false);
    // Sources triées par montant décroissant, familles dans l'ordre vitales / autres / épargne / reliquat.
    expect(flow.nodes.filter((n) => n.column === 0).map((n) => n.id)).toEqual(['in:salaire', 'in:locatif']);
    expect(flow.nodes.filter((n) => n.column === 2).map((n) => n.id)).toEqual([
      'essential',
      'discretionary',
      'saving',
      'unallocated',
    ]);
    expectBalanced(flow);
  });

  it('par poste : revenus ligne à ligne et 5e colonne des postes', () => {
    const flow = budgetFlow(LINES, 'lines');
    expect(flow.columns).toBe(5);
    expect(flow.nodes.filter((n) => n.column === 0).map((n) => n.label)).toEqual(['Salaire', 'Loyer perçu', 'Prime']);
    const lines = flow.nodes.filter((n) => n.level === 'line');
    expect(lines.map((n) => n.label)).toEqual(['Loyer', 'EDF', 'Restaurants', 'Cinéma', 'Livret A']);
    expect(lines.every((n) => n.column === 4)).toBe(true);
    expectBalanced(flow);
  });

  it('déficit : les sorties qui dépassent les revenus sont couvertes par un nœud source', () => {
    const flow = budgetFlow(
      [
        ...LINES,
        ...budgetLines([budgetItem({ id: 'voy', category: 'loisirs', label: 'Voyage', amount: 36_000, frequency: 'yearly' })]),
      ],
      'categories'
    );
    const deficit = flow.nodes.find((n) => n.id === 'deficit')!;
    expect(deficit.value).toBeCloseTo(outflows + 3000 - income, 9);
    expect(flow.total).toBeCloseTo(outflows + 3000, 9);
    expect(flow.nodes.some((n) => n.id === 'unallocated')).toBe(false);
    expectBalanced(flow);
  });

  it('ignore les montants nuls et renvoie un graphe vide sans flux', () => {
    expect(budgetFlow([], 'categories')).toMatchObject({ nodes: [], links: [], total: 0 });
    const zero = budgetLines([budgetItem({ kind: 'income', category: 'salaire', amount: 0 })]);
    expect(budgetFlow(zero, 'lines').nodes).toEqual([]);
  });

  it('sans revenus, tout le budget vient du déficit', () => {
    const flow = budgetFlow(budgetLines([budgetItem({ category: 'logement', amount: 800 })]), 'categories');
    expect(flow.nodes.filter((n) => n.column === 0).map((n) => n.id)).toEqual(['deficit']);
    expect(flow.total).toBe(800);
    expectBalanced(flow);
  });
});

const OPTS: FlowLayoutOptions = {
  width: 600,
  scale: 300,
  nodeWidth: 10,
  nodeGap: 8,
  minSlot: 30,
  padLeft: 90,
  padRight: 110,
  padY: 6,
};

describe('layoutFlow', () => {
  const flow = budgetFlow(LINES, 'categories');
  const layout = layoutFlow(flow, OPTS);
  const k = OPTS.scale / flow.total;

  it('hauteur des nœuds et épaisseur des rubans proportionnelles aux montants', () => {
    for (const n of layout.nodes) expect(n.h).toBeCloseTo(n.value * k, 9);
    for (const l of layout.links) expect(l.width).toBeCloseTo(l.value * k, 9);
    expect(layout.nodes.find((n) => n.id === FLOW_BUDGET_ID)!.h).toBeCloseTo(OPTS.scale, 9);
  });

  it('colonnes réparties entre les marges de libellés', () => {
    const xs = [...new Set(layout.nodes.map((n) => n.x))].sort((a, b) => a - b);
    const step = (OPTS.width - OPTS.padLeft - OPTS.padRight - OPTS.nodeWidth) / 3;
    expect(xs).toEqual([0, 1, 2, 3].map((c) => OPTS.padLeft + c * step));
  });

  it('places des nœuds d’une colonne sans chevauchement, libellés espacés d’au moins minSlot', () => {
    for (let c = 0; c < flow.columns; c++) {
      const col = layout.nodes.filter((n) => n.column === c);
      for (let i = 1; i < col.length; i++) {
        expect(col[i].cy - col[i - 1].cy).toBeGreaterThanOrEqual(OPTS.minSlot + OPTS.nodeGap - 1e-9);
        expect(col[i].y).toBeGreaterThanOrEqual(col[i - 1].y + col[i - 1].h);
      }
      for (const n of col) {
        expect(n.y).toBeGreaterThanOrEqual(OPTS.padY - 1e-9);
        expect(n.y + n.h).toBeLessThanOrEqual(layout.height - OPTS.padY + 1e-9);
      }
    }
  });

  it('rubans empilés à l’intérieur de leurs nœuds, de bord à bord', () => {
    const byId = new Map(layout.nodes.map((n) => [n.id, n]));
    for (const l of layout.links) {
      const s = byId.get(l.source)!;
      const t = byId.get(l.target)!;
      expect(l.x0).toBe(s.x + OPTS.nodeWidth);
      expect(l.x1).toBe(t.x);
      expect(l.y0 - l.width / 2).toBeGreaterThanOrEqual(s.y - 1e-9);
      expect(l.y0 + l.width / 2).toBeLessThanOrEqual(s.y + s.h + 1e-9);
      expect(l.y1 - l.width / 2).toBeGreaterThanOrEqual(t.y - 1e-9);
      expect(l.y1 + l.width / 2).toBeLessThanOrEqual(t.y + t.h + 1e-9);
    }
    // Les rubans sortants du Budget couvrent toute sa hauteur, sans trou.
    const out = layout.links.filter((l) => l.source === FLOW_BUDGET_ID);
    const budget = byId.get(FLOW_BUDGET_ID)!;
    expect(out[0].y0 - out[0].width / 2).toBeCloseTo(budget.y, 9);
    const last = out[out.length - 1];
    expect(last.y0 + last.width / 2).toBeCloseTo(budget.y + budget.h, 9);
  });

  it('graphe vide : rien à dessiner', () => {
    expect(layoutFlow(budgetFlow([], 'lines'), OPTS)).toEqual({ nodes: [], links: [], width: 600, height: 0 });
  });

  it('linkPath : courbe horizontale entre les deux extrémités', () => {
    expect(linkPath({ x0: 0, y0: 10, x1: 100, y1: 50 })).toBe('M 0.00 10.00 C 50.00 10.00, 50.00 50.00, 100.00 50.00');
  });
});

describe('flowConnected', () => {
  const flow = budgetFlow(LINES, 'lines');

  it('une famille allume le Budget, ses catégories et ses postes, pas les revenus', () => {
    const set = flowConnected(flow, 'discretionary');
    expect([...set].sort()).toEqual(
      ['budget', 'discretionary', 'discretionary:loisirs', 'discretionary:loisirs:cine', 'discretionary:loisirs:resto'].sort()
    );
  });

  it('un revenu n’allume que lui et le Budget', () => {
    expect([...flowConnected(flow, 'in:sal')].sort()).toEqual(['budget', 'in:sal']);
  });

  it('un poste remonte jusqu’au Budget', () => {
    expect([...flowConnected(flow, 'essential:energie:edf')].sort()).toEqual(
      ['budget', 'essential', 'essential:energie', 'essential:energie:edf'].sort()
    );
  });

  it('le Budget allume tout le diagramme', () => {
    expect(flowConnected(flow, FLOW_BUDGET_ID).size).toBe(flow.nodes.length);
  });
});
