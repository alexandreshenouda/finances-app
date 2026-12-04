/** Éditeur de la répartition cible du profil « Personnalisé » (rubrique Diversification). */
import { Button, Card } from '@/components/ui';
import { C, FONT, RADIUS, SPACE, TABULAR, TOUCH_MIN, useStyles } from '@/constants/theme';
import { formatPct } from '@/lib/format';
import { useStore } from '@/lib/store';
import {
  ALLOCATION_BUCKET_LABELS,
  ALLOCATION_BUCKET_ORDER,
  type AllocationBucket,
  type CustomAllocation,
} from '@/lib/types';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';

type Draft = Record<AllocationBucket, string>;

const toDraft = (a: CustomAllocation): Draft =>
  Object.fromEntries(ALLOCATION_BUCKET_ORDER.map((b) => [b, String(a[b])])) as Draft;

/** Champ vide = 0 % ; `NaN` pour une saisie qui n'est pas un pourcentage valide. */
function parsePct(s: string): number {
  const trimmed = s.trim();
  if (!trimmed) return 0;
  const v = Number(trimmed.replace(',', '.'));
  return Number.isFinite(v) && v >= 0 && v <= 100 ? v : NaN;
}

function makeStyles() {
  return StyleSheet.create({
    title: { color: C.text, fontSize: FONT.md, fontWeight: '700' },
    hint: { color: C.textFaint, fontSize: FONT.sm, marginTop: SPACE.xs, marginBottom: SPACE.sm, lineHeight: 16 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: TOUCH_MIN,
      paddingVertical: SPACE.xs,
    },
    label: { color: C.text, fontSize: FONT.md, flex: 1 },
    inputWrap: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xs },
    input: {
      width: 72,
      minHeight: 40,
      backgroundColor: C.cardAlt,
      borderRadius: RADIUS.sm,
      paddingHorizontal: SPACE.md,
      paddingVertical: SPACE.sm,
      color: C.text,
      fontSize: FONT.md,
      textAlign: 'right',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: C.border,
      ...TABULAR,
    },
    inputInvalid: { borderColor: C.negative },
    unit: { color: C.textDim, fontSize: FONT.md, width: 16 },
    totalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: SPACE.sm,
      paddingTop: SPACE.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: C.border,
    },
    totalLabel: { color: C.textDim, fontSize: FONT.md, fontWeight: '600' },
    totalValue: { fontSize: FONT.md, fontWeight: '700', ...TABULAR },
    message: { fontSize: FONT.sm, marginTop: SPACE.xs },
    button: { marginTop: SPACE.md },
  });
}

export function CustomAllocationEditor() {
  const styles = useStyles(makeStyles);
  const { t } = useTranslation();
  const saved = useStore((s) => s.customAllocation);
  const setCustomAllocation = useStore((s) => s.setCustomAllocation);
  const [draft, setDraft] = useState<Draft>(() => toDraft(saved));

  // Un import de sauvegarde remplace la répartition enregistrée : on repart d'elle.
  useEffect(() => setDraft(toDraft(saved)), [saved]);

  const values = useMemo(
    () => Object.fromEntries(ALLOCATION_BUCKET_ORDER.map((b) => [b, parsePct(draft[b])])) as CustomAllocation,
    [draft]
  );
  const allNumbers = ALLOCATION_BUCKET_ORDER.every((b) => Number.isFinite(values[b]));
  const total = allNumbers ? ALLOCATION_BUCKET_ORDER.reduce((sum, b) => sum + values[b], 0) : NaN;
  const totalOk = allNumbers && Math.abs(total - 100) < 0.05;
  const dirty = ALLOCATION_BUCKET_ORDER.some((b) => values[b] !== saved[b]);

  const message = !allNumbers
    ? t('diversification.perso_invalide')
    : !totalOk
      ? t('diversification.perso_total_ko', { total: formatPct(total) })
      : dirty
        ? t('diversification.perso_non_enregistre')
        : null;

  return (
    <Card>
      <Text style={styles.title}>{t('diversification.perso_titre')}</Text>
      <Text style={styles.hint}>{t('diversification.perso_hint')}</Text>
      {ALLOCATION_BUCKET_ORDER.map((bucket) => (
        <View key={bucket} style={styles.row}>
          <Text style={styles.label}>{ALLOCATION_BUCKET_LABELS[bucket]}</Text>
          <View style={styles.inputWrap}>
            <TextInput
              value={draft[bucket]}
              onChangeText={(text) => setDraft((d) => ({ ...d, [bucket]: text }))}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={C.textFaint}
              selectTextOnFocus
              accessibilityLabel={t('diversification.perso_champ', { bucket: ALLOCATION_BUCKET_LABELS[bucket] })}
              style={[styles.input, !Number.isFinite(values[bucket]) && styles.inputInvalid]}
            />
            <Text style={styles.unit}>%</Text>
          </View>
        </View>
      ))}
      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>{t('diversification.perso_total')}</Text>
        <Text style={[styles.totalValue, { color: totalOk ? C.positive : C.warning }]}>
          {allNumbers ? formatPct(total) : '—'}
        </Text>
      </View>
      {message ? (
        <Text style={[styles.message, { color: totalOk ? C.textFaint : C.warning }]}>{message}</Text>
      ) : null}
      <Button
        title={t('diversification.perso_enregistrer')}
        onPress={() => setCustomAllocation(values)}
        disabled={!totalOk || !dirty}
        style={styles.button}
      />
    </Card>
  );
}
