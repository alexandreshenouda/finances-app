/** Diagramme de flux du budget (Sankey) : revenus → Budget → dépenses vitales / autres
 *  dépenses / épargne programmée / non affecté → catégories → postes.
 *  Construction du graphe et mise en page en pixels, purement arithmétiques : le composant
 *  `BudgetFlowChart` ne fait que dessiner. */
import type { BudgetLine } from './budget';
import type { BudgetCategory } from './types';

/** Niveau de détail : catégories (4 colonnes) ou postes (revenus ligne à ligne + 5e colonne). */
export type FlowDetail = 'categories' | 'lines';
export const FLOW_DETAILS: FlowDetail[] = ['categories', 'lines'];

/** Famille d'un nœud — détermine sa couleur. */
export type FlowGroup = 'income' | 'deficit' | 'budget' | 'essential' | 'discretionary' | 'saving' | 'unallocated';

/** Place d'un nœud dans le diagramme. */
export type FlowLevel = 'source' | 'budget' | 'group' | 'category' | 'line';

export interface FlowNode {
  id: string;
  column: number;
  level: FlowLevel;
  group: FlowGroup;
  /** Montant mensuel en EUR. */
  value: number;
  /** Catégorie (nœuds catégorie et poste, sources par catégorie). */
  category?: BudgetCategory;
  /** Libellé saisi (nœuds poste). */
  label?: string;
}

export interface FlowLink {
  source: string;
  target: string;
  value: number;
}

export interface BudgetFlow {
  nodes: FlowNode[];
  links: FlowLink[];
  /** Valeur du nœud Budget = revenus + déficit éventuel (EUR/mois). */
  total: number;
  /** Revenus mensuels (base des pourcentages affichés). */
  income: number;
  columns: number;
}

export const FLOW_BUDGET_ID = 'budget';

const byValueDesc = <T extends { value: number }>(a: T, b: T) => b.value - a.value;

/** Somme des lignes par clé, triée par montant décroissant. */
function sumBy<K>(lines: BudgetLine[], key: (l: BudgetLine) => K): { key: K; value: number; lines: BudgetLine[] }[] {
  const m = new Map<K, { key: K; value: number; lines: BudgetLine[] }>();
  for (const l of lines) {
    const k = key(l);
    const e = m.get(k) ?? { key: k, value: 0, lines: [] };
    e.value += l.monthly;
    e.lines.push(l);
    m.set(k, e);
  }
  return Array.from(m.values()).sort(byValueDesc);
}

/**
 * Graphe du budget. Les sorties (dépenses + épargne programmée) qui dépassent les revenus
 * sont couvertes par un nœud source « déficit », le reliquat positif part dans un nœud
 * « non affecté » : le nœud Budget est ainsi toujours équilibré.
 */
export function budgetFlow(lines: BudgetLine[], detail: FlowDetail): BudgetFlow {
  const nodes: FlowNode[] = [];
  const links: FlowLink[] = [];
  const valid = lines.filter((l) => l.monthly > 0 && Number.isFinite(l.monthly));
  const incomeLines = valid.filter((l) => l.kind === 'income');
  const income = incomeLines.reduce((a, l) => a + l.monthly, 0);
  const groups: { group: Exclude<FlowGroup, 'income' | 'deficit' | 'budget' | 'unallocated'>; lines: BudgetLine[] }[] = [
    { group: 'essential', lines: valid.filter((l) => l.kind === 'expense' && l.essential) },
    { group: 'discretionary', lines: valid.filter((l) => l.kind === 'expense' && !l.essential) },
    { group: 'saving', lines: valid.filter((l) => l.kind === 'saving') },
  ];
  const outflows = groups.reduce((a, g) => a + g.lines.reduce((s, l) => s + l.monthly, 0), 0);
  const total = Math.max(income, outflows);
  const columns = detail === 'lines' ? 5 : 4;
  if (!(total > 0)) return { nodes, links, total: 0, income, columns };

  // Colonne 0 : sources (par catégorie ou ligne à ligne) + déficit.
  const sources =
    detail === 'lines'
      ? incomeLines
          .map((l) => ({ id: `in:${l.id}`, value: l.monthly, category: l.category, label: l.label }))
          .sort(byValueDesc)
      : sumBy(incomeLines, (l) => l.category).map((c) => ({
          id: `in:${c.key}`,
          value: c.value,
          category: c.key,
          label: undefined,
        }));
  for (const s of sources) {
    nodes.push({ id: s.id, column: 0, level: 'source', group: 'income', value: s.value, category: s.category, label: s.label });
    links.push({ source: s.id, target: FLOW_BUDGET_ID, value: s.value });
  }
  if (outflows > income) {
    nodes.push({ id: 'deficit', column: 0, level: 'source', group: 'deficit', value: outflows - income });
    links.push({ source: 'deficit', target: FLOW_BUDGET_ID, value: outflows - income });
  }

  nodes.push({ id: FLOW_BUDGET_ID, column: 1, level: 'budget', group: 'budget', value: total });

  // Colonnes 2+ : familles, catégories, postes.
  for (const g of groups) {
    const value = g.lines.reduce((a, l) => a + l.monthly, 0);
    if (!(value > 0)) continue;
    const gid = g.group;
    nodes.push({ id: gid, column: 2, level: 'group', group: g.group, value });
    links.push({ source: FLOW_BUDGET_ID, target: gid, value });
    for (const c of sumBy(g.lines, (l) => l.category)) {
      const cid = `${gid}:${c.key}`;
      nodes.push({ id: cid, column: 3, level: 'category', group: g.group, value: c.value, category: c.key });
      links.push({ source: gid, target: cid, value: c.value });
      if (detail !== 'lines') continue;
      for (const l of [...c.lines].sort((a, b) => b.monthly - a.monthly)) {
        const lid = `${cid}:${l.id}`;
        nodes.push({ id: lid, column: 4, level: 'line', group: g.group, value: l.monthly, category: l.category, label: l.label });
        links.push({ source: cid, target: lid, value: l.monthly });
      }
    }
  }
  if (income > outflows) {
    nodes.push({ id: 'unallocated', column: 2, level: 'group', group: 'unallocated', value: income - outflows });
    links.push({ source: FLOW_BUDGET_ID, target: 'unallocated', value: income - outflows });
  }

  return { nodes, links, total, income, columns };
}

// ─── Mise en page ───────────────────────────────────────────────────────────

export interface FlowLayoutOptions {
  /** Largeur totale du dessin (px). */
  width: number;
  /** Hauteur (px) représentant le total du nœud Budget. */
  scale: number;
  nodeWidth: number;
  /** Espace vertical entre deux nœuds d'une même colonne. */
  nodeGap: number;
  /** Hauteur réservée minimale par nœud (place de son libellé), même si son flux est fin. */
  minSlot: number;
  /** Marges réservées aux libellés de la première (gauche) et de la dernière colonne (droite). */
  padLeft: number;
  padRight: number;
  padY: number;
}

export interface PositionedNode extends FlowNode {
  x: number;
  /** Haut du rectangle dessiné. */
  y: number;
  /** Hauteur dessinée (∝ montant). */
  h: number;
  /** Centre vertical de la place réservée (ancre du libellé). */
  cy: number;
}

export interface PositionedLink extends FlowLink {
  /** Abscisses de départ (bord droit de la source) et d'arrivée (bord gauche de la cible). */
  x0: number;
  x1: number;
  /** Ordonnées du milieu du ruban au départ et à l'arrivée. */
  y0: number;
  y1: number;
  /** Épaisseur du ruban (∝ montant). */
  width: number;
}

export interface FlowLayout {
  nodes: PositionedNode[];
  links: PositionedLink[];
  width: number;
  height: number;
}

/**
 * Positionne nœuds et rubans. Chaque colonne garde l'ordre du graphe et est centrée
 * verticalement ; la hauteur d'un nœud est proportionnelle à son montant, mais sa place
 * fait au moins `minSlot` pour que les libellés ne se chevauchent pas. Les rubans sortants
 * (puis entrants) s'empilent dans l'ordre de leurs cibles (puis sources).
 */
export function layoutFlow(flow: BudgetFlow, o: FlowLayoutOptions): FlowLayout {
  if (flow.nodes.length === 0) return { nodes: [], links: [], width: o.width, height: 0 };
  const k = o.scale / flow.total;
  const span = Math.max(0, o.width - o.padLeft - o.padRight - o.nodeWidth);
  const step = flow.columns > 1 ? span / (flow.columns - 1) : 0;

  const cols: FlowNode[][] = Array.from({ length: flow.columns }, () => []);
  for (const n of flow.nodes) cols[n.column].push(n);
  const slot = (n: FlowNode) => Math.max(n.value * k, o.minSlot);
  const colHeight = (col: FlowNode[]) =>
    col.reduce((a, n) => a + slot(n), 0) + Math.max(0, col.length - 1) * o.nodeGap;
  const inner = Math.max(...cols.map(colHeight));

  const pos = new Map<string, PositionedNode>();
  cols.forEach((col, c) => {
    let y = o.padY + (inner - colHeight(col)) / 2;
    for (const n of col) {
      const s = slot(n);
      const h = n.value * k;
      pos.set(n.id, { ...n, x: o.padLeft + c * step, y: y + (s - h) / 2, h, cy: y + s / 2 });
      y += s + o.nodeGap;
    }
  });

  const outOffset = new Map<string, number>();
  const inOffset = new Map<string, number>();
  const links: PositionedLink[] = flow.links.map((l) => {
    const s = pos.get(l.source)!;
    const t = pos.get(l.target)!;
    const w = l.value * k;
    const so = outOffset.get(l.source) ?? 0;
    const to = inOffset.get(l.target) ?? 0;
    outOffset.set(l.source, so + w);
    inOffset.set(l.target, to + w);
    return { ...l, x0: s.x + o.nodeWidth, x1: t.x, y0: s.y + so + w / 2, y1: t.y + to + w / 2, width: w };
  });

  return {
    nodes: flow.nodes.map((n) => pos.get(n.id)!),
    links,
    width: o.width,
    height: inner + 2 * o.padY,
  };
}

/** Tracé SVG du milieu d'un ruban (courbe de Bézier horizontale), à dessiner en trait épais. */
export function linkPath(l: Pick<PositionedLink, 'x0' | 'x1' | 'y0' | 'y1'>): string {
  const xm = (l.x0 + l.x1) / 2;
  const f = (v: number) => v.toFixed(2);
  return `M ${f(l.x0)} ${f(l.y0)} C ${f(xm)} ${f(l.y0)}, ${f(xm)} ${f(l.y1)}, ${f(l.x1)} ${f(l.y1)}`;
}

/**
 * Nœuds reliés à `nodeId` : ses ancêtres et descendants, sans traverser le nœud Budget (sinon
 * toucher un revenu allumerait tout le diagramme) — sauf si c'est lui qu'on touche.
 */
export function flowConnected(flow: BudgetFlow, nodeId: string): Set<string> {
  const seen = new Set<string>([nodeId]);
  const walk = (from: string, dir: 'down' | 'up') => {
    if (from === FLOW_BUDGET_ID && from !== nodeId) return;
    for (const l of flow.links) {
      const [a, b] = dir === 'down' ? [l.source, l.target] : [l.target, l.source];
      if (a !== from) continue;
      const fresh = !seen.has(b);
      seen.add(b);
      if (fresh) walk(b, dir);
    }
  };
  walk(nodeId, 'down');
  walk(nodeId, 'up');
  return seen;
}
