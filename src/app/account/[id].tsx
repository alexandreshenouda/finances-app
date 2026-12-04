/** Détail d'un compte : courbe, lignes, frais, mise à jour de valeur. */
import { AccountFlows } from '@/components/AccountFlows';
import { LineChart } from '@/components/LineChart';
import { Button, Card, Chips, Dot, Empty, PeriodChips, Pill, SectionTitle, Segmented } from '@/components/ui';
import { C, CONTENT, FONT, RADIUS, TABULAR, useStyles } from '@/constants/theme';
import { mergeCandidates } from '@/lib/accountMerge';
import { confirmAction } from '@/lib/confirm';
import { formatDate, formatDuration, formatEur, formatMoney, formatPct, formatQuantity, monthsBetween, todayKey } from '@/lib/format';
import { toEur } from '@/lib/fx';
import {
    accountCurrentValue,
    accountGain,
    accountShare,
    buildSeries,
    holdingCurrency,
    holdingPerfPct,
    holdingValueEur,
    lastSnapshot,
    performanceSeries
} from '@/lib/portfolio';
import { useStore } from '@/lib/store';
import { ACCOUNT_TYPE_COLORS, ACCOUNT_TYPE_LABELS, CHART_MODES, type ChartMode, type Period } from '@/lib/types';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

function makeStyles() {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: 16, paddingBottom: 40, ...CONTENT },
    headerRow: { flexDirection: 'row', alignItems: 'center' },
    chartControls: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 8,
    },
    typeLabel: { color: C.textDim, fontSize: FONT.sm, fontWeight: '600' },
    institution: { color: C.textFaint, fontSize: FONT.sm },
    value: { color: C.text, fontSize: FONT.hero, fontWeight: '700', marginTop: 6, ...TABULAR },
    gain: { fontSize: FONT.md, fontWeight: '600', marginTop: 4 },
    gainLabel: { color: C.textFaint, fontSize: FONT.sm, fontWeight: '400' },
    ownership: { color: C.textDim, fontSize: FONT.sm, fontWeight: '600', marginTop: 2 },
    lastUpdate: { color: C.textFaint, fontSize: FONT.sm, marginTop: 2 },
    latentRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
    holdingRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
    rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
    holdingName: { color: C.text, fontSize: FONT.md, fontWeight: '500' },
    holdingSub: { color: C.textFaint, fontSize: FONT.sm, marginTop: 2 },
    holdingValue: { color: C.text, fontSize: FONT.md, fontWeight: '600', ...TABULAR },
    syncNote: { color: C.textFaint, fontSize: FONT.sm, paddingHorizontal: 4, marginTop: 4 },
    manualHint: { color: C.textDim, fontSize: FONT.sm, marginBottom: 10 },
    manualInput: {
      flex: 1,
      backgroundColor: C.cardAlt,
      borderRadius: RADIUS.sm,
      paddingHorizontal: 12,
      color: C.text,
      fontSize: FONT.md,
    },
    feeRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
    feeLabel: { color: C.textDim, fontSize: FONT.md },
    feeValue: { color: C.text, fontSize: FONT.md, fontWeight: '600', ...TABULAR },
    feeNotes: { color: C.textFaint, fontSize: FONT.sm, marginTop: 8 },
    eyeBtn: { padding: 4, marginLeft: 6 },
  });
}

export default function AccountDetail() {
  const styles = useStyles(makeStyles);
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const account = useStore((s) => s.accounts.find((a) => a.id === id));
  const allHoldings = useStore((s) => s.holdings);
  const snapshots = useStore((s) => s.snapshots);
  const rates = useStore((s) => s.fxRates);
  useStore((s) => s.privacyMode); // re-render au changement de mode confidentialité (masquage dans format.ts)
  const isRevolutImport = useStore((s) =>
    s.connections.some((c) => c.provider === 'revolut' && c.id === s.accounts.find((a) => a.id === id)?.connectionId)
  );
  const recordSnapshot = useStore((s) => s.recordSnapshot);
  const deleteAccount = useStore((s) => s.deleteAccount);
  // Fusion manuel → synchronisé : proposée dès qu'un compte de l'autre type existe.
  const canMerge = useStore((s) => {
    const acc = s.accounts.find((a) => a.id === id);
    return !!acc && mergeCandidates(acc, s.accounts).length > 0;
  });

  const defaultPeriod = useStore((s) => s.defaultPeriod);
  const chartMode = useStore((s) => s.chartMode);
  const setChartMode = useStore((s) => s.setChartMode);
  const CHART_MODE_LABELS: Record<ChartMode, string> = {
    value: t('chart.mode_valeur'),
    percent: t('chart.mode_performance'),
  };
  const [periodOverride, setPeriodOverride] = useState<Period | null>(null);
  const period = periodOverride ?? defaultPeriod;
  const [manualValue, setManualValue] = useState('');

  const holdings = useMemo(() => allHoldings.filter((h) => h.accountId === id), [allHoldings, id]);
  const series = useMemo(
    () => (account ? buildSeries([account.id], snapshots, period) : []),
    [account, snapshots, period]
  );
  // Vue % : +/- value latente (lignes avec PRU) si son historique couvre la période, sinon solde.
  const perf = useMemo(
    () =>
      account && chartMode === 'percent'
        ? performanceSeries([account.id], snapshots, series, period)
        : undefined,
    [account, chartMode, snapshots, series, period]
  );
  const displayPoints = perf?.points ?? series;

  if (!account) {
    return <Empty text={t('accountDetail.introuvable')} />;
  }

  const value = accountCurrentValue(account, allHoldings, snapshots, rates);
  const gain = accountGain(account, allHoldings, rates);
  const share = accountShare(account);
  // Badge du mode % : dernier point de la courbe latente, sinon +/- value actuelle (PRU) tant que
  // l'historique ne suffit pas à tracer la courbe (compte connecté récemment, par exemple).
  const latestLatent = perf?.basis === 'latent' ? perf.points[perf.points.length - 1] : undefined;
  const latentBadge = perf
    ? latestLatent
      ? { abs: latestLatent.rawValue!, pct: latestLatent.value }
      : gain?.pct !== undefined
        ? { abs: gain.abs, pct: gain.pct }
        : undefined
    : undefined;
  const last = lastSnapshot(account.id, snapshots);
  const isSynced = !!account.connectionId;
  const accountCurrency = account.currency ?? 'EUR';
  const fees = account.fees;
  const hasFees =
    fees && (fees.entryPct !== undefined || fees.managementPct !== undefined || fees.custodyAnnual !== undefined || fees.notes);

  const saveManualValue = () => {
    const v = parseFloat(manualValue.replace(',', '.'));
    if (!Number.isFinite(v)) return;
    // Saisie dans la devise du compte ; le snapshot (courbes) est toujours en EUR.
    if (holdings.length === 0 && account.cashBalance !== undefined) {
      useStore.getState().upsertAccount({ ...account, cashBalance: v });
    }
    recordSnapshot(account.id, toEur(v, accountCurrency, rates), 'manual');
    setManualValue('');
  };

  const onDelete = () =>
    confirmAction(
      t('accountDetail.supprimer_titre'),
      t('accountDetail.supprimer_confirm', { name: account.name }),
      () => {
        deleteAccount(account.id);
        router.back();
      }
    );

  return (
    <>
      <Stack.Screen options={{ title: account.name }} />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Card>
          <View style={styles.headerRow}>
            <Dot color={ACCOUNT_TYPE_COLORS[account.type]} />
            <Text style={styles.typeLabel}>{ACCOUNT_TYPE_LABELS[account.type]}</Text>
            {account.institution ? <Text style={styles.institution}> · {account.institution}</Text> : null}
            {accountCurrency !== 'EUR' ? <Text style={styles.institution}> · {accountCurrency}</Text> : null}
          </View>
          <Text style={styles.value}>{formatEur(value)}</Text>
          {gain && (
            <Text style={[styles.gain, { color: gain.abs >= 0 ? C.positive : C.negative }]}>
              {gain.abs >= 0 ? '+' : ''}
              {formatEur(gain.abs)}
              {gain.pct !== undefined ? `  (${formatPct(gain.pct, true)})` : ''}
              <Text style={styles.gainLabel}>  {t('accountDetail.plus_value_latente')}</Text>
            </Text>
          )}
          {share < 1 && (
            <Text style={styles.ownership}>
              {t('accountDetail.votre_part', { pct: formatPct(account.ownershipPct!), amount: formatEur(value * share) })}
            </Text>
          )}
          {account.openingDate && (
            <Text style={styles.lastUpdate}>
              {t('accountDetail.ouvert_le', {
                date: formatDate(account.openingDate),
                duration: formatDuration(Math.max(0, monthsBetween(account.openingDate, todayKey()))),
              })}
            </Text>
          )}
          {last && (
            <Text style={styles.lastUpdate}>
              {t('accountDetail.derniere_valeur', {
                date: formatDate(last.date),
                source: last.source === 'manual' ? t('accountDetail.source_saisie') : last.source === 'sync' ? t('accountDetail.source_synchro') : t('accountDetail.source_cours'),
              })}
            </Text>
          )}
          <View style={{ height: 12 }} />
          <View style={styles.chartControls}>
            <PeriodChips value={period} onChange={setPeriodOverride} style={{ marginBottom: 0 }} />
            <Segmented
              options={CHART_MODES}
              value={chartMode}
              onChange={setChartMode}
              labels={CHART_MODE_LABELS}
              style={{ marginBottom: 0 }}
            />
          </View>
          {latentBadge && (
            <View style={styles.latentRow}>
              <Pill
                color={latentBadge.abs >= 0 ? C.positive : C.negative}
                text={`${latentBadge.abs >= 0 ? '+' : ''}${formatEur(latentBadge.abs)}  ·  ${formatPct(latentBadge.pct, true)}`}
              />
              <Text style={styles.gainLabel}>{t('chart.plus_value_latente')}</Text>
            </View>
          )}
          <LineChart points={displayPoints} color={ACCOUNT_TYPE_COLORS[account.type]} mode={chartMode} />
          {perf && displayPoints.length >= 2 && (
            <Text style={styles.lastUpdate}>
              {perf.basis === 'latent'
                ? t('chart.perf_latente_note')
                : gain
                  ? t('chart.perf_latente_en_cours')
                  : t('chart.perf_solde_note')}
            </Text>
          )}
        </Card>

        <SectionTitle>{t('accountDetail.lignes_titre')}</SectionTitle>
        <Card style={{ paddingVertical: 4 }}>
          {(account.cashBalance ?? 0) !== 0 && (
            <View style={[styles.holdingRow, holdings.length > 0 && styles.rowBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.holdingName}>{t('accountDetail.liquidites')}</Text>
                {accountCurrency !== 'EUR' && (
                  <Text style={styles.holdingSub}>{formatMoney(account.cashBalance!, accountCurrency, true)}</Text>
                )}
              </View>
              <Text style={styles.holdingValue}>
                {formatEur(toEur(account.cashBalance!, accountCurrency, rates))}
              </Text>
            </View>
          )}
          {holdings.length === 0 && (account.cashBalance ?? 0) === 0 && (
            <Empty text={t('accountDetail.aucune_ligne')} />
          )}
          {holdings.map((h, i) => {
            const perf = holdingPerfPct(h);
            const hCur = holdingCurrency(h, account);
            return (
              <Pressable
                key={h.id}
                onPress={() =>
                  router.push({ pathname: '/holding-detail' as any, params: { holdingId: h.id } })
                }
                style={[styles.holdingRow, i < holdings.length - 1 && styles.rowBorder]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.holdingName}>{h.name}</Text>
                  <Text style={styles.holdingSub}>
                    {formatQuantity(h.quantity)} × {h.unitPrice !== undefined ? formatMoney(h.unitPrice, hCur, true) : '—'}
                    {h.feesPct !== undefined ? `  ·  ${t('accountDetail.frais', { pct: formatPct(h.feesPct, false, 2) })}` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={styles.holdingValue}>{formatEur(holdingValueEur(h, account, rates))}</Text>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation?.();
                        router.push({
                          pathname: '/analyse',
                          params: {
                            section: 'ai',
                            symbol: h.symbol ?? h.isin ?? h.name,
                            isin: h.isin ?? '',
                            name: h.name,
                            holdingId: h.id,
                          },
                        });
                      }}
                      hitSlop={8}
                      style={({ pressed }) => [styles.eyeBtn, { opacity: pressed ? 0.5 : 1 }]}
                    >
                      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                        <Path
                          d="M12 3L14.2 8.5L20 10.7L14.2 12.9L12 18.4L9.8 12.9L4 10.7L9.8 8.5L12 3Z"
                          stroke={C.accent}
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <Path
                          d="M19 16L19.8 18.2L22 19L19.8 19.8L19 22L18.2 19.8L16 19L18.2 18.2L19 16Z"
                          stroke={C.accent}
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </Svg>
                    </Pressable>
                    {!isSynced && (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation?.();
                          router.push({ pathname: '/holding-form', params: { accountId: account.id, holdingId: h.id } });
                        }}
                        hitSlop={8}
                        style={({ pressed }) => [styles.eyeBtn, { opacity: pressed ? 0.5 : 1 }]}
                      >
                        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                          <Path
                            d="M12 20H21M16.5 3.5A2.121 2.121 0 0 1 19.5 6.5L7 19L3 20L4 16L16.5 3.5Z"
                            stroke={C.textDim}
                            strokeWidth={2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </Svg>
                      </Pressable>
                    )}
                  </View>
                  {perf !== undefined && (
                    <Text style={{ color: perf >= 0 ? C.positive : C.negative, fontSize: FONT.sm, fontWeight: '600' }}>
                      {formatPct(perf, true)}
                    </Text>
                  )}
                </View>
              </Pressable>
            );
          })}
        </Card>
        {!isSynced && (
          <Button
            title={t('accountDetail.ajouter_ligne')}
            variant="secondary"
            onPress={() => router.push({ pathname: '/holding-form', params: { accountId: account.id } })}
          />
        )}
        {isRevolutImport && (
          <Button
            title={t('accountDetail.importer_releve_revolut')}
            variant="secondary"
            onPress={() => router.push({ pathname: '/revolut-import', params: { accountId: account.id } })}
          />
        )}
        {isSynced && (
          <Text style={styles.syncNote}>{t(isRevolutImport ? 'accountDetail.import_note' : 'accountDetail.sync_note')}</Text>
        )}

        <AccountFlows account={account} />

        {!isSynced && holdings.length === 0 && (
          <>
            <SectionTitle>{t('accountDetail.maj_valeur_titre')}</SectionTitle>
            <Card>
              <Text style={styles.manualHint}>
                {t('accountDetail.maj_valeur_hint', {
                  currency: accountCurrency,
                  converted: accountCurrency !== 'EUR' ? t('accountDetail.converti_eur') : '',
                })}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={manualValue}
                  onChangeText={setManualValue}
                  placeholder={t('accountDetail.maj_valeur_placeholder')}
                  placeholderTextColor={C.textFaint}
                  keyboardType="decimal-pad"
                  style={styles.manualInput}
                />
                <Button title={t('common.save')} onPress={saveManualValue} style={{ marginVertical: 0 }} />
              </View>
            </Card>
          </>
        )}

        {hasFees && (
          <>
            <SectionTitle>{t('accountDetail.frais_titre')}</SectionTitle>
            <Card>
              {fees!.entryPct !== undefined && <FeeRow label={t('forms.frais_entree')} value={formatPct(fees!.entryPct)} />}
              {fees!.managementPct !== undefined && <FeeRow label={t('forms.frais_gestion')} value={formatPct(fees!.managementPct)} />}
              {fees!.custodyAnnual !== undefined && <FeeRow label={t('accountDetail.frais_garde_an')} value={formatEur(fees!.custodyAnnual, true)} />}
              {fees!.notes ? <Text style={styles.feeNotes}>{fees!.notes}</Text> : null}
            </Card>
          </>
        )}

        <View style={{ height: 16 }} />
        <Button
          title={t('accountDetail.modifier')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/account-form', params: { accountId: account.id } })}
        />
        {canMerge && (
          <Button
            title={t('accountDetail.fusionner')}
            variant="secondary"
            onPress={() => router.push({ pathname: '/account-merge', params: { accountId: account.id } })}
          />
        )}
        <Button title={t('accountDetail.supprimer_bouton')} variant="danger" onPress={onDelete} />
      </ScrollView>
    </>
  );
}

function FeeRow({ label, value }: { label: string; value: string }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.feeRow}>
      <Text style={styles.feeLabel}>{label}</Text>
      <Text style={styles.feeValue}>{value}</Text>
    </View>
  );
}
