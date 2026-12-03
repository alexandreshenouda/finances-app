/**
 * Fusion d'un compte saisi à la main dans un compte synchronisé (voir `lib/accountMerge.ts`).
 * Ouvert depuis l'un ou l'autre compte : on choisit l'autre côté de la paire, l'écran affiche
 * ce qui sera repris / écarté, puis la fusion supprime le compte manuel.
 */
import { Button, Card, Dot, EmptyState, ListCard, ListRow, SectionTitle } from '@/components/ui';
import { C, CONTENT, FONT, RADIUS, useStyles } from '@/constants/theme';
import { mergeCandidates, planAccountMerge, type AccountMergePlan } from '@/lib/accountMerge';
import { confirmAction } from '@/lib/confirm';
import { formatDate, formatEur } from '@/lib/format';
import { accountCurrentValue } from '@/lib/portfolio';
import { useStore } from '@/lib/store';
import { ACCOUNT_TYPE_COLORS, ACCOUNT_TYPE_LABELS, type Account } from '@/lib/types';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

function makeStyles() {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: 16, paddingBottom: 40, ...CONTENT },
    intro: { color: C.textDim, fontSize: FONT.sm, marginBottom: 4 },
    line: { color: C.text, fontSize: FONT.md, marginBottom: 8 },
    lineDim: { color: C.textDim, fontSize: FONT.sm, marginBottom: 8 },
    radio: {
      width: 20,
      height: 20,
      borderRadius: RADIUS.pill,
      borderWidth: 2,
      borderColor: C.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioOn: { borderColor: C.accent },
    radioDot: { width: 10, height: 10, borderRadius: RADIUS.pill, backgroundColor: C.accent },
  });
}

export default function AccountMerge() {
  const styles = useStyles(makeStyles);
  const { t } = useTranslation();
  const router = useRouter();
  const { accountId } = useLocalSearchParams<{ accountId: string }>();
  const accounts = useStore((s) => s.accounts);
  const holdings = useStore((s) => s.holdings);
  const snapshots = useStore((s) => s.snapshots);
  const cashFlows = useStore((s) => s.cashFlows);
  const investmentOps = useStore((s) => s.investmentOps);
  const rates = useStore((s) => s.fxRates);
  useStore((s) => s.privacyMode); // re-render au changement de mode confidentialité (masquage dans format.ts)
  const mergeAccounts = useStore((s) => s.mergeAccounts);

  const account = accounts.find((a) => a.id === accountId);
  const candidates = useMemo(() => (account ? mergeCandidates(account, accounts) : []), [account, accounts]);
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const other = candidates.find((a) => a.id === picked) ?? (candidates.length === 1 ? candidates[0] : undefined);

  // Le compte ouvert peut être l'un ou l'autre côté : la source est toujours le compte manuel.
  const fromSynced = !!account?.connectionId;
  const plan = useMemo(() => {
    if (!account || !other) return undefined;
    const [sourceId, targetId] = fromSynced ? [other.id, account.id] : [account.id, other.id];
    return planAccountMerge({ accounts, holdings, snapshots, cashFlows, investmentOps }, sourceId, targetId);
  }, [account, other, fromSynced, accounts, holdings, snapshots, cashFlows, investmentOps]);

  if (!account) return <EmptyState text={t('accountDetail.introuvable')} />;

  const merge = (p: AccountMergePlan) =>
    confirmAction(
      t('accountMerge.confirm_titre'),
      t('accountMerge.confirm', { source: p.source.name, target: p.target.name }),
      () => {
        if (!mergeAccounts(p.source.id, p.target.id)) return;
        // Le compte manuel n'existe plus : on repart de la racine vers le compte fusionné.
        router.dismissAll();
        router.push({ pathname: '/account/[id]', params: { id: p.target.id } });
      },
      { confirmText: t('accountMerge.bouton'), cancelText: t('common.cancel') }
    );

  const renderCandidate = (a: Account, i: number) => (
    <ListRow
      key={a.id}
      title={a.name}
      subtitle={[ACCOUNT_TYPE_LABELS[a.type], a.institution].filter(Boolean).join(' · ')}
      value={formatEur(accountCurrentValue(a, holdings, snapshots, rates))}
      left={
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={[styles.radio, other?.id === a.id && styles.radioOn]}>
            {other?.id === a.id ? <View style={styles.radioDot} /> : null}
          </View>
          <View style={{ width: 10 }} />
          <Dot color={ACCOUNT_TYPE_COLORS[a.type]} />
        </View>
      }
      onPress={() => setPicked(a.id)}
      selected={other?.id === a.id}
      chevron={false}
      last={i === candidates.length - 1}
    />
  );

  return (
    <>
      <Stack.Screen options={{ title: t('accountMerge.titre') }} />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          {t(fromSynced ? 'accountMerge.intro_synchro' : 'accountMerge.intro_manuel', { name: account.name })}
        </Text>

        {candidates.length === 0 ? (
          <EmptyState text={t(fromSynced ? 'accountMerge.aucun_candidat_synchro' : 'accountMerge.aucun_candidat_manuel')} />
        ) : (
          <>
            <SectionTitle>{t(fromSynced ? 'accountMerge.choisir_manuel' : 'accountMerge.choisir_synchro')}</SectionTitle>
            <ListCard>{candidates.map(renderCandidate)}</ListCard>
          </>
        )}

        {plan && (
          <>
            <SectionTitle>{t('accountMerge.apercu_titre')}</SectionTitle>
            <Card>
              <MergePreview plan={plan} />
            </Card>
            <Button title={t('accountMerge.bouton')} onPress={() => merge(plan)} />
          </>
        )}
      </ScrollView>
    </>
  );
}

function MergePreview({ plan }: { plan: AccountMergePlan }) {
  const styles = useStyles(makeStyles);
  const { t } = useTranslation();
  const dates = plan.snapshots.map((s) => s.date).sort();
  const lines: { key: string; text: string; dim?: boolean }[] = [];

  lines.push(
    dates.length > 0
      ? {
          key: 'hist',
          text: t('accountMerge.historique_repris', {
            count: dates.length,
            from: formatDate(dates[0]),
            to: formatDate(dates[dates.length - 1]),
          }),
        }
      : { key: 'hist', text: t('accountMerge.historique_aucun') }
  );
  if (plan.snapshotsDropped > 0 && plan.syncedFrom) {
    lines.push({
      key: 'hist-drop',
      dim: true,
      text: t('accountMerge.historique_ecarte', { count: plan.snapshotsDropped, date: formatDate(plan.syncedFrom) }),
    });
  }
  if (plan.cashFlows.length > 0) {
    lines.push({ key: 'flows', text: t('accountMerge.flux_repris', { count: plan.cashFlows.length }) });
  }
  if (plan.cashFlowsDropped > 0) {
    lines.push({ key: 'flows-drop', dim: true, text: t('accountMerge.flux_ecartes', { count: plan.cashFlowsDropped }) });
  }
  if (plan.investmentOps.length > 0) {
    lines.push({ key: 'ops', text: t('accountMerge.operations_reprises', { count: plan.investmentOps.length }) });
  }
  if (plan.investmentOpsDropped > 0) {
    lines.push({
      key: 'ops-drop',
      dim: true,
      text: t('accountMerge.operations_ecartees', { count: plan.investmentOpsDropped }),
    });
  }
  if (plan.filledFields.length > 0) {
    lines.push({
      key: 'fields',
      text: t('accountMerge.champs_repris', {
        fields: plan.filledFields.map((f) => t(`accountMerge.champ_${f}`)).join(', '),
      }),
    });
  }
  lines.push({ key: 'keep', dim: true, text: t('accountMerge.garde', { name: plan.target.name }) });
  if (plan.source.type !== plan.target.type) {
    lines.push({
      key: 'type',
      dim: true,
      text: t('accountMerge.type_different', { type: ACCOUNT_TYPE_LABELS[plan.target.type] }),
    });
  }
  if (plan.holdingsDropped > 0) {
    lines.push({ key: 'holdings', dim: true, text: t('accountMerge.lignes_supprimees', { count: plan.holdingsDropped }) });
  }
  lines.push({ key: 'delete', text: t('accountMerge.suppression', { name: plan.source.name }) });

  return (
    <>
      {lines.map((l) => (
        <Text key={l.key} style={l.dim ? styles.lineDim : styles.line}>
          {l.text}
        </Text>
      ))}
    </>
  );
}
