/** Import du relevé de compte-titres Revolut (CSV) : choix du fichier, aperçu, écriture. */
import { Button, Card, Checkbox, Chips, Field, ListCard, ListRow, SectionTitle } from '@/components/ui';
import { C, CONTENT, FONT, useStyles } from '@/constants/theme';
import { notify } from '@/lib/confirm';
import { formatDate, formatEur, formatMoney, formatQuantity } from '@/lib/format';
import {
  applyRevolutImport,
  cashEur,
  previewMerge,
  replayLedger,
  revolutImportAccounts,
  type RevolutCsvParse,
} from '@/lib/imports/revolut';
import {
  applyRevolutConsolidated,
  consolidatedWarnings,
  defaultSelection,
  existingConsolidatedAccount,
  parseRevolutFile,
  type ConsolidatedParse,
} from '@/lib/imports/revolutConsolidated';
import { refreshAllPrices } from '@/lib/prices';
import { useStore } from '@/lib/store';
import { ACCOUNT_TYPE_LABELS, CURRENCIES, type AccountType, type Currency } from '@/lib/types';
import { File } from 'expo-file-system';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

const NEW = '__new__';
const NEW_TYPES: AccountType[] = ['cto', 'pea'];

function makeStyles() {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: 16, paddingBottom: 40, ...CONTENT },
    text: { color: C.textDim, fontSize: FONT.sm, lineHeight: 19 },
    step: { color: C.text, fontSize: FONT.sm, lineHeight: 20 },
    fileName: { color: C.text, fontSize: FONT.md, fontWeight: '600', marginBottom: 4 },
    warn: { color: C.warning, fontSize: FONT.sm, lineHeight: 18, marginTop: 6 },
    label: { color: C.textDim, fontSize: FONT.sm, marginBottom: 6 },
  });
}

/** Choisit un fichier texte : sélecteur système sur mobile, `<input type=file>` sur le web. */
async function pickTextFile(): Promise<{ name: string; text: string } | null> {
  if (Platform.OS === 'web') {
    const doc = (globalThis as any).document;
    return new Promise((resolve) => {
      const input = doc.createElement('input');
      input.type = 'file';
      input.accept = '.csv,text/csv';
      input.onchange = async () => {
        const f = input.files?.[0];
        resolve(f ? { name: f.name, text: await f.text() } : null);
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  }
  const picked = await File.pickFileAsync({
    mimeTypes: ['text/*', 'application/csv', 'application/vnd.ms-excel', 'application/octet-stream'],
  });
  if (picked.canceled || !picked.result) return null;
  return { name: picked.result.name, text: picked.result.textSync() };
}

export default function RevolutImport() {
  const styles = useStyles(makeStyles);
  const { t } = useTranslation();
  const router = useRouter();
  const { accountId } = useLocalSearchParams<{ accountId?: string }>();
  useStore((s) => s.privacyMode); // montants masqués en mode confidentialité
  const rates = useStore((s) => s.fxRates);
  const allOps = useStore((s) => s.investmentOps);
  useStore((s) => s.accounts); // liste des comptes cibles à jour
  const targets = revolutImportAccounts();

  const [file, setFile] = useState<{ name: string; parse: RevolutCsvParse } | null>(null);
  const [conso, setConso] = useState<{ name: string; parse: ConsolidatedParse } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const hasBankSync = useStore((s) => s.connections.some((c) => c.provider === 'enablebanking'));
  const [target, setTarget] = useState<string>(
    accountId && targets.some((a) => a.id === accountId) ? accountId : targets[0]?.id ?? NEW
  );
  const [newName, setNewName] = useState('Revolut');
  const [newType, setNewType] = useState<AccountType>('cto');
  const [busy, setBusy] = useState(false);

  const preview = useMemo(() => {
    if (!file?.parse.window) return null;
    const existing = target === NEW ? [] : allOps.filter((o) => o.accountId === target);
    const diff = previewMerge(existing, file.parse);
    // Journal tel qu'il sera après l'import : hors fenêtre du fichier + fichier.
    const { from, to } = file.parse.window;
    const incoming = new Set(file.parse.ops.map((o) => o.externalId));
    const merged = [
      ...existing.filter((o) => !incoming.has(o.externalId) && (o.timestamp < from || o.timestamp > to)),
      ...file.parse.ops,
    ];
    const ledger = replayLedger(merged);
    return { diff, ledger, cash: cashEur(ledger, rates) };
  }, [file, target, allOps, rates]);

  const pick = async () => {
    try {
      const picked = await pickTextFile();
      if (!picked) return;
      const read = parseRevolutFile(picked.text);
      if (read.kind === 'consolidated') {
        setFile(null);
        setConso({ name: picked.name, parse: read.parse });
        setSelected(defaultSelection(read.parse, hasBankSync));
      } else {
        setConso(null);
        setFile({ name: picked.name, parse: read.parse });
      }
    } catch (e: any) {
      setFile(null);
      setConso(null);
      notify(t('revolutImport.lecture_impossible'), String(e?.message ?? e));
    }
  };

  const run = () => {
    if (!file) return;
    setBusy(true);
    try {
      const r = applyRevolutImport(
        file.parse,
        target === NEW ? { newAccount: { name: newName.trim() || 'Revolut', type: newType } } : { accountId: target }
      );
      // Cours Yahoo des lignes importées, en arrière-plan (sans bloquer l'écran).
      refreshAllPrices().catch(() => undefined);
      notify(t('revolutImport.termine'), r.warnings.length > 0 ? r.warnings.join('\n') : t('revolutImport.termine_ok'));
      router.replace({ pathname: '/account/[id]', params: { id: r.accountId } });
    } catch (e: any) {
      notify(t('revolutImport.import_impossible'), String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const runConso = () => {
    if (!conso) return;
    setBusy(true);
    try {
      const r = applyRevolutConsolidated(conso.parse, selected);
      notify(t('revolutImport.termine'), t('revolutImport.conso_termine', { count: r.accountIds.length }));
      router.replace('/patrimoine');
    } catch (e: any) {
      notify(t('revolutImport.import_impossible'), String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: string) =>
    setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));

  const targetOptions = [...targets.map((a) => a.id), NEW];
  const targetLabels: Record<string, string> = { [NEW]: t('revolutImport.nouveau_compte') };
  for (const a of targets) targetLabels[a.id] = a.name;

  return (
    <>
      <Stack.Screen options={{ title: t('revolutImport.titre') }} />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Card>
          <Text style={styles.text}>{t('revolutImport.intro')}</Text>
          <Text style={[styles.step, { marginTop: 8 }]}>{t('revolutImport.etapes')}</Text>
          <Text style={[styles.text, { marginTop: 8 }]}>{t('revolutImport.dedoublonnage')}</Text>
        </Card>

        <Button
          title={file || conso ? t('revolutImport.changer_fichier') : t('revolutImport.choisir_fichier')}
          variant="secondary"
          onPress={pick}
        />

        {conso && (
          <>
            <SectionTitle>{t('revolutImport.apercu')}</SectionTitle>
            <Card>
              <Text style={styles.fileName}>{conso.name}</Text>
              <Text style={styles.text}>
                {t('revolutImport.conso_intro', {
                  count: conso.parse.accounts.length,
                  date: conso.parse.endDate ? formatDate(conso.parse.endDate) : '—',
                })}
              </Text>
              {hasBankSync && <Text style={styles.text}>{t('revolutImport.conso_enable_banking')}</Text>}
              {consolidatedWarnings(conso.parse).map((w) => (
                <Text key={w} style={styles.warn}>
                  {w}
                </Text>
              ))}
            </Card>
            <Card>
              {conso.parse.accounts.map((a) => {
                const supported = (CURRENCIES as string[]).includes(a.currency);
                const balance =
                  a.closingNative !== undefined && supported
                    ? formatMoney(a.closingNative, a.currency as Currency, true)
                    : formatEur(a.closingEur ?? 0, true);
                const interest = a.interest.reduce((sum, i) => sum + i.amountEur, 0);
                const details = [
                  ACCOUNT_TYPE_LABELS[a.type],
                  balance,
                  t('revolutImport.conso_jours', { count: a.history.length }),
                  interest > 0 ? t('revolutImport.conso_interets', { amount: formatEur(interest, true) }) : undefined,
                  a.ownershipPct !== undefined ? t('revolutImport.conso_quote_part', { pct: a.ownershipPct }) : undefined,
                  existingConsolidatedAccount(a) ? t('revolutImport.conso_deja_importe') : undefined,
                ].filter(Boolean);
                return (
                  <View key={a.key} style={{ marginBottom: 10 }}>
                    <Checkbox label={a.title} value={selected.includes(a.key)} onChange={() => toggle(a.key)} />
                    <Text style={styles.text}>{details.join('  ·  ')}</Text>
                  </View>
                );
              })}
            </Card>
            <Button title={t('revolutImport.importer')} onPress={runConso} loading={busy} disabled={selected.length === 0} />
          </>
        )}

        {file && (
          <>
            <SectionTitle>{t('revolutImport.apercu')}</SectionTitle>
            <Card>
              <Text style={styles.fileName}>{file.name}</Text>
              {file.parse.window ? (
                <Text style={styles.text}>
                  {t('revolutImport.periode', {
                    from: formatDate(file.parse.window.from),
                    to: formatDate(file.parse.window.to),
                    count: file.parse.ops.length,
                    rows: file.parse.rows,
                  })}
                </Text>
              ) : (
                <Text style={styles.warn}>{t('errors.rv_aucune_operation')}</Text>
              )}
              {preview && (
                <Text style={styles.text}>
                  {t('revolutImport.effet', {
                    added: preview.diff.added,
                    unchanged: preview.diff.unchanged,
                    removed: preview.diff.removed,
                  })}
                </Text>
              )}
              {file.parse.skipped.map((s) => (
                <Text key={s.type} style={styles.warn}>
                  {t('revolutImport.ignorees', { type: s.type, count: s.count })}
                </Text>
              ))}
              {preview?.ledger.warnings.map((w) => (
                <Text key={w} style={styles.warn}>
                  {w}
                </Text>
              ))}
            </Card>

            {preview && (
              <ListCard>
                {preview.ledger.positions.map((p) => (
                  <ListRow
                    key={p.ticker}
                    title={p.ticker}
                    subtitle={t('revolutImport.quantite', { quantity: formatQuantity(p.quantity) })}
                    value={formatEur(p.costEur, true)}
                    valueSub={t('revolutImport.pru', { pru: formatEur(p.costEur / p.quantity, true) })}
                  />
                ))}
                <ListRow title={t('revolutImport.especes')} value={formatEur(preview.cash, true)} last />
              </ListCard>
            )}

            <SectionTitle>{t('revolutImport.compte_cible')}</SectionTitle>
            <Card>
              <Chips options={targetOptions} value={target} onChange={setTarget} labels={targetLabels} />
              {target === NEW && (
                <>
                  <Field label={t('revolutImport.nom_compte')} value={newName} onChangeText={setNewName} />
                  <Text style={styles.label}>{t('revolutImport.type_compte')}</Text>
                  <Chips
                    options={NEW_TYPES}
                    value={newType}
                    onChange={setNewType}
                    labels={{ cto: ACCOUNT_TYPE_LABELS.cto, pea: ACCOUNT_TYPE_LABELS.pea }}
                  />
                </>
              )}
            </Card>

            <Button title={t('revolutImport.importer')} onPress={run} loading={busy} disabled={!file.parse.window} />
          </>
        )}
      </ScrollView>
    </>
  );
}
