/** Diagramme de flux du budget (Sankey) : revenus → Budget → familles → catégories (→ postes).
 *  Graphe et positions viennent de `src/lib/budgetFlow.ts` ; ce composant ne fait que dessiner.
 *  Toucher un bloc isole ses flux et affiche son montant. Plus large que l'écran (téléphone),
 *  le dessin défile horizontalement. */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { C, FONT, RADIUS, SPACE, TABULAR, useStyles } from '@/constants/theme';
import {
  budgetFlow,
  flowConnected,
  FLOW_BUDGET_ID,
  layoutFlow,
  linkPath,
  type FlowDetail,
  type FlowGroup,
  type FlowNode,
  type FlowLayoutOptions,
} from '@/lib/budgetFlow';
import type { BudgetLine } from '@/lib/budget';
import { formatEur, formatPct } from '@/lib/format';
import { ACCOUNT_TYPE_COLORS, BUDGET_CATEGORY_LABELS } from '@/lib/types';

const NODE_WIDTH = 10;
const PAD_LEFT = 96;
const PAD_RIGHT = 108;
/** Écart minimal entre deux colonnes (place des libellés des colonnes du milieu). */
const MIN_STEP = 112;
const LABEL_GAP = 6;
/** Largeur moyenne d'un caractère à `FONT.xs` (estimation pour tronquer les libellés). */
const CHAR_WIDTH = 6.6;

/** Texte SVG : sans précision, le navigateur prend une police à empattements. */
const SVG_FONT = Platform.select({ web: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', default: undefined });

const LAYOUT: Omit<FlowLayoutOptions, 'width'> = {
  scale: 300,
  nodeWidth: NODE_WIDTH,
  nodeGap: 6,
  minSlot: 30,
  padLeft: PAD_LEFT,
  padRight: PAD_RIGHT,
  padY: 4,
};

/** Couleur d'une famille — mêmes teintes que la carte « Où vont vos revenus ». */
export function flowGroupColor(group: FlowGroup): string {
  switch (group) {
    case 'income':
      return ACCOUNT_TYPE_COLORS.courant;
    case 'deficit':
      return C.negative;
    case 'budget':
      return C.textDim;
    case 'essential':
      return C.accent;
    case 'discretionary':
      return C.warning;
    case 'saving':
      return C.positive;
    case 'unallocated':
      return C.textFaint;
  }
}

function makeStyles() {
  return StyleSheet.create({
    info: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 44,
      paddingHorizontal: SPACE.md,
      paddingVertical: SPACE.sm,
      marginBottom: SPACE.sm,
      borderRadius: RADIUS.sm,
      backgroundColor: C.cardAlt,
    },
    swatch: { width: 10, height: 10, borderRadius: RADIUS.xs, marginRight: SPACE.sm },
    infoLabel: { color: C.text, fontSize: FONT.md, fontWeight: '600', flex: 1 },
    infoValue: { color: C.text, fontSize: FONT.md, fontWeight: '600', textAlign: 'right', ...TABULAR },
    infoSub: { color: C.textFaint, fontSize: FONT.xs, textAlign: 'right', ...TABULAR },
    hint: { color: C.textFaint, fontSize: FONT.sm, flex: 1 },
    hit: { position: 'absolute' },
  });
}

export function BudgetFlowChart({ lines, detail }: { lines: BudgetLine[]; detail: FlowDetail }) {
  const styles = useStyles(makeStyles);
  const { t } = useTranslation();
  const [containerWidth, setContainerWidth] = useState(0);
  const [selected, setSelected] = useState<string | undefined>();

  const flow = useMemo(() => budgetFlow(lines, detail), [lines, detail]);
  const minWidth = PAD_LEFT + PAD_RIGHT + NODE_WIDTH + (flow.columns - 1) * MIN_STEP;
  const width = Math.max(containerWidth, minWidth);
  const layout = useMemo(() => layoutFlow(flow, { ...LAYOUT, width }), [flow, width]);
  const step = flow.columns > 1 ? (width - PAD_LEFT - PAD_RIGHT - NODE_WIDTH) / (flow.columns - 1) : 0;

  // Sélection obsolète (poste supprimé, changement de niveau de détail) : ignorée.
  const selectedNode = selected ? flow.nodes.find((n) => n.id === selected) : undefined;
  const lit = useMemo(() => (selectedNode ? flowConnected(flow, selectedNode.id) : undefined), [flow, selectedNode]);

  const nodeLabel = (n: FlowNode): string => {
    if (n.label) return n.label;
    if (n.category) return BUDGET_CATEGORY_LABELS[n.category];
    switch (n.group) {
      case 'budget':
        return t('budget.flux_budget');
      case 'deficit':
        return t('budget.flux_deficit');
      case 'essential':
        return t('budget.part_vitales');
      case 'discretionary':
        return t('budget.part_autres');
      case 'saving':
        return t('budget.part_epargne_programmee');
      default:
        return t('budget.part_non_affecte');
    }
  };
  const labelRoom = (n: FlowNode) =>
    n.column === 0 ? PAD_LEFT - LABEL_GAP - 4 : n.column === flow.columns - 1 ? PAD_RIGHT - LABEL_GAP - 4 : step - NODE_WIDTH - 2 * LABEL_GAP;
  const truncate = (s: string, room: number) => {
    const max = Math.max(4, Math.floor(room / CHAR_WIDTH));
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  };

  if (layout.nodes.length === 0) return null;

  const colorOf = new Map(flow.nodes.map((n) => [n.id, flowGroupColor(n.group)]));
  const onLayout = (e: LayoutChangeEvent) => setContainerWidth(Math.round(e.nativeEvent.layout.width));
  const toggle = (id: string) => setSelected((prev) => (prev === id ? undefined : id));

  return (
    <View onLayout={onLayout}>
      {selectedNode ? (
        <Pressable
          style={styles.info}
          onPress={() => setSelected(undefined)}
          accessibilityRole="button"
          accessibilityLabel={t('budget.flux_effacer')}
        >
          <View style={[styles.swatch, { backgroundColor: flowGroupColor(selectedNode.group) }]} />
          <Text style={styles.infoLabel} numberOfLines={2}>
            {nodeLabel(selectedNode)}
          </Text>
          <View>
            <Text style={styles.infoValue}>{t('budget.par_mois', { amount: formatEur(selectedNode.value) })}</Text>
            {flow.income > 0 && (
              <Text style={styles.infoSub}>
                {t('budget.flux_part_revenus', { pct: formatPct((selectedNode.value / flow.income) * 100) })}
              </Text>
            )}
          </View>
        </Pressable>
      ) : (
        <View style={styles.info}>
          <Text style={styles.hint}>
            {t(width > containerWidth && containerWidth > 0 ? 'budget.flux_aide_defiler' : 'budget.flux_aide')}
          </Text>
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={width > containerWidth} scrollEnabled={width > containerWidth}>
        <View>
          <Svg
            width={layout.width}
            height={layout.height}
            accessibilityLabel={t('budget.flux_a11y', {
              income: formatEur(flow.income),
              total: formatEur(flow.total),
            })}
          >
            {layout.links.map((l) => {
              const far = l.target === FLOW_BUDGET_ID ? l.source : l.target;
              const on = !lit || (lit.has(l.source) && lit.has(l.target));
              return (
                <Path
                  key={`${l.source}>${l.target}`}
                  d={linkPath(l)}
                  stroke={colorOf.get(far)}
                  strokeOpacity={lit ? (on ? 0.6 : 0.08) : 0.32}
                  strokeWidth={Math.max(l.width, 1)}
                  fill="none"
                />
              );
            })}
            {layout.nodes.map((n) => {
              const color = colorOf.get(n.id)!;
              const dim = lit && !lit.has(n.id);
              const first = n.column === 0;
              const last = n.column === flow.columns - 1;
              const room = labelRoom(n);
              const tx = first ? n.x - LABEL_GAP : n.x + NODE_WIDTH + LABEL_GAP;
              const anchor = first ? 'end' : 'start';
              const name = truncate(nodeLabel(n), room);
              const amount = formatEur(n.value);
              // Colonnes du milieu : libellé posé sur les rubans, détouré à la couleur de la carte.
              const halo = !first && !last;
              const slot = Math.max(n.h, LAYOUT.minSlot);
              return (
                <G key={n.id} opacity={dim ? 0.3 : 1}>
                  <Rect x={n.x} y={n.y} width={NODE_WIDTH} height={Math.max(n.h, 1.5)} rx={2} fill={color} />
                  {halo && (
                    <>
                      <SvgText x={tx} y={n.cy - 2} fontFamily={SVG_FONT} fontSize={FONT.xs} fontWeight="600" textAnchor={anchor} stroke={C.card} strokeWidth={4} strokeLinejoin="round">
                        {name}
                      </SvgText>
                      <SvgText x={tx} y={n.cy + 12} fontFamily={SVG_FONT} fontSize={FONT.xs} textAnchor={anchor} stroke={C.card} strokeWidth={4} strokeLinejoin="round">
                        {amount}
                      </SvgText>
                    </>
                  )}
                  <SvgText x={tx} y={n.cy - 2} fontFamily={SVG_FONT} fontSize={FONT.xs} fontWeight="600" textAnchor={anchor} fill={C.text}>
                    {name}
                  </SvgText>
                  <SvgText x={tx} y={n.cy + 12} fontFamily={SVG_FONT} fontSize={FONT.xs} textAnchor={anchor} fill={C.textDim}>
                    {amount}
                  </SvgText>
                </G>
              );
            })}
          </Svg>
          {/* Zones tactiles (bloc + libellé) posées par-dessus le dessin : les gestes sur les
              éléments SVG passent mal sur le web. */}
          {layout.nodes.map((n) => {
            const room = labelRoom(n);
            const slot = Math.max(n.h, LAYOUT.minSlot);
            const active = n.id === selectedNode?.id;
            return (
              <Pressable
                key={n.id}
                onPress={() => toggle(n.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${nodeLabel(n)}, ${t('budget.par_mois', { amount: formatEur(n.value) })}`}
                style={[
                  styles.hit,
                  {
                    left: n.column === 0 ? n.x - room - LABEL_GAP : n.x - 2,
                    top: n.cy - slot / 2,
                    width: room + NODE_WIDTH + LABEL_GAP + 2,
                    height: slot,
                  },
                ]}
              />
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}
