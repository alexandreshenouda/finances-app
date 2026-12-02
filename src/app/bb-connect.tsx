/**
 * Connexion BoursoBank (site client rejoué, non officiel). Flux : identifiant + mot de passe
 * → éventuelle validation dans l'app BoursoBank → lecture des comptes et positions → choix des
 * comptes à importer (pré-décochés s'ils sont déjà suivis via Enable Banking) → import.
 * L'identifiant et le choix des comptes sont stockés chiffrés ; le mot de passe seulement si
 * l'utilisateur le demande.
 */
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Card, Checkbox, Field, SectionTitle } from '@/components/ui';
import { C, CONTENT, FONT, useStyles } from '@/constants/theme';
import { notify } from '@/lib/confirm';
import { loadCredentials, persistExternalAccounts } from '@/lib/connectors';
import {
  bbAwaitMfa,
  bbBuildAccounts,
  bbFetchPortfolio,
  bbLogin,
  bbStartMfa,
  type BbMfaHandle,
} from '@/lib/connectors/boursobank';
import type { ExternalAccount } from '@/lib/connectors/types';
import { formatEur } from '@/lib/format';
import { nativeCookiesAvailable } from '@/lib/nativeCookies';
import { connectionSecretKey, setSecret } from '@/lib/secure';
import { useStore } from '@/lib/store';
import { ACCOUNT_TYPE_LABELS } from '@/lib/types';

type Phase = 'login' | 'approval' | 'fetching';

interface BbCredentials {
  clientNumber: string;
  /** Présent seulement si l'utilisateur a choisi de le mémoriser. */
  password?: string;
  /** `externalId` des comptes que l'utilisateur ne veut pas importer. */
  excludedIds?: string[];
}

function makeStyles() {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: 16, paddingBottom: 40, ...CONTENT },
    warn: { color: C.warning, fontSize: FONT.sm, lineHeight: 18 },
    err: { color: C.negative, fontSize: FONT.sm, lineHeight: 18 },
    hint: { color: C.textDim, fontSize: FONT.sm, lineHeight: 18, marginBottom: 8 },
    status: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    statusText: { flex: 1, color: C.text, fontSize: FONT.md, lineHeight: 20 },
  });
}

function accountTotal(a: ExternalAccount): number {
  return (a.cashBalanceEur ?? 0) + a.holdings.reduce((s, h) => s + h.quantity * h.unitPriceEur, 0);
}

export default function BbConnect() {
  const styles = useStyles(makeStyles);
  const { t } = useTranslation();
  useStore((s) => s.privacyMode);
  const { connectionId } = useLocalSearchParams<{ connectionId?: string }>();
  const router = useRouter();
  const upsertConnection = useStore((s) => s.upsertConnection);
  const connections = useStore((s) => s.connections);
  const storeAccounts = useStore((s) => s.accounts);

  const existingConn = connections.find(
    (c) => c.provider === 'boursobank' && (connectionId ? c.id === connectionId : true)
  );

  const [clientNumber, setClientNumber] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [savedExcluded, setSavedExcluded] = useState<string[] | null>(null);
  const [mfa, setMfa] = useState<BbMfaHandle | null>(null);
  const [phase, setPhase] = useState<Phase | null>(null);
  const [fetched, setFetched] = useState<{ accounts: ExternalAccount[]; warnings: string[] } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const cancelledRef = useRef(false);

  const nativeMissing = Platform.OS !== 'web' && !nativeCookiesAvailable();

  useEffect(() => {
    if (!existingConn) return;
    loadCredentials<BbCredentials>(existingConn.id).then((c) => {
      if (!c) return;
      setClientNumber(c.clientNumber ?? '');
      if (c.password) {
        setPassword(c.password);
        setRemember(true);
      }
      setSavedExcluded(c.excludedIds ?? []);
    });
  }, [existingConn?.id]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
    };
  }, []);

  /** Comptes courants / livrets BoursoBank déjà importés par une connexion Enable Banking. */
  const ebCovered = useMemo(() => {
    const ebIds = new Set(connections.filter((c) => c.provider === 'enablebanking').map((c) => c.id));
    return storeAccounts.some(
      (a) => a.connectionId && ebIds.has(a.connectionId) && /bourso/i.test(`${a.institution ?? ''} ${a.name}`)
    );
  }, [connections, storeAccounts]);

  const isEbOverlap = (a: ExternalAccount) => ebCovered && (a.type === 'courant' || a.type === 'livret');

  const startLogin = async () => {
    cancelledRef.current = false;
    setPhase('login');
    try {
      const result = await bbLogin(clientNumber, password.trim());
      if (cancelledRef.current) return;
      if (result.status === 'mfa') {
        setMfa(result.handle);
        setPhase('approval');
        await bbAwaitMfa(result.handle, { shouldAbort: () => cancelledRef.current });
        if (cancelledRef.current) return;
        setMfa(null);
      }
      setPhase('fetching');
      const portfolio = await bbFetchPortfolio();
      if (cancelledRef.current) return;
      const accounts = bbBuildAccounts(portfolio.accounts, portfolio.summaries);
      const excluded = savedExcluded;
      setSelected(
        new Set(
          accounts
            .filter((a) => (excluded ? !excluded.includes(a.externalId) : !isEbOverlap(a)))
            .map((a) => a.externalId)
        )
      );
      setFetched({ accounts, warnings: portfolio.warnings });
    } catch (e: any) {
      if (!cancelledRef.current) notify(t('bbConnect.connexion_impossible'), String(e?.message ?? e));
      setMfa(null);
    } finally {
      setPhase(null);
    }
  };

  const importSelected = async () => {
    if (!fetched) return;
    const conn = existingConn ?? upsertConnection({ provider: 'boursobank', label: 'BoursoBank' });
    const excludedIds = fetched.accounts.filter((a) => !selected.has(a.externalId)).map((a) => a.externalId);
    await setSecret(
      connectionSecretKey(conn.id),
      JSON.stringify({
        clientNumber: clientNumber.trim(),
        ...(remember ? { password: password.trim() } : {}),
        excludedIds,
      } satisfies BbCredentials)
    );
    const accounts = fetched.accounts.filter((a) => selected.has(a.externalId));
    persistExternalAccounts(conn, { accounts, warnings: fetched.warnings });
    const positions = accounts.reduce((n, a) => n + a.holdings.length, 0);
    notify(
      t('bbConnect.connecte_titre'),
      fetched.warnings.length > 0
        ? t('bbConnect.import_avertissements', { warnings: fetched.warnings.slice(0, 3).join(' · ') })
        : t('bbConnect.import_ok', { accounts: accounts.length, positions })
    );
    router.back();
  };

  const resend = async () => {
    if (!mfa) return;
    try {
      await bbStartMfa(mfa);
      notify(t('bbConnect.demande_renvoyee_titre'), t('bbConnect.demande_renvoyee_texte'));
    } catch (e: any) {
      notify(t('bbConnect.echec'), String(e?.message ?? e));
    }
  };

  const cancel = () => {
    if (phase) {
      cancelledRef.current = true;
      setMfa(null);
      setPhase(null);
    } else {
      router.back();
    }
  };

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <>
      <Stack.Screen options={{ title: 'BoursoBank' }} />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Card style={{ borderColor: C.warning }}>
          <Text style={styles.warn}>{t('bbConnect.avertissement')}</Text>
        </Card>

        {Platform.OS === 'web' && (
          <Card style={{ borderColor: C.negative }}>
            <Text style={styles.err}>{t('bbConnect.indisponible_web')}</Text>
          </Card>
        )}
        {nativeMissing && (
          <Card style={{ borderColor: C.negative }}>
            <Text style={styles.err}>{t('errors.module_cookies_absent')}</Text>
          </Card>
        )}

        {fetched ? (
          <>
            <SectionTitle>{t('bbConnect.choix_titre')}</SectionTitle>
            <Card>
              <Text style={styles.hint}>{t('bbConnect.choix_hint')}</Text>
              {fetched.accounts.map((a) => (
                <Checkbox
                  key={a.externalId}
                  label={[
                    `${a.name} · ${ACCOUNT_TYPE_LABELS[a.type]} · ${formatEur(accountTotal(a))}`,
                    isEbOverlap(a) ? ` (${t('bbConnect.deja_eb')})` : '',
                  ].join('')}
                  value={selected.has(a.externalId)}
                  onChange={(on) => toggle(a.externalId, on)}
                />
              ))}
            </Card>
            <Button title={t('bbConnect.importer')} onPress={importSelected} disabled={selected.size === 0} />
          </>
        ) : (
          <>
            <Card>
              <Field
                label={t('bbConnect.identifiant')}
                value={clientNumber}
                onChangeText={setClientNumber}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="number-pad"
                editable={!phase}
              />
              <Field
                label={t('bbConnect.mot_de_passe')}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                keyboardType="number-pad"
                placeholder="••••••••"
                editable={!phase}
                hint={t('bbConnect.secret_hint')}
              />
              <Checkbox label={t('bbConnect.memoriser')} value={remember} onChange={setRemember} />
            </Card>

            {phase ? (
              <Card>
                <View style={styles.status}>
                  <ActivityIndicator color={C.accent} size="small" />
                  <Text style={styles.statusText}>
                    {phase === 'login'
                      ? t('bbConnect.etape_login')
                      : phase === 'approval'
                        ? t('bbConnect.approuver_attente')
                        : t('bbConnect.etape_recuperation')}
                  </Text>
                </View>
                {phase === 'approval' && mfa && (
                  <Button
                    title={t('bbConnect.renvoyer_demande')}
                    variant="secondary"
                    onPress={resend}
                    style={{ marginTop: 12 }}
                  />
                )}
              </Card>
            ) : (
              <Button
                title={t('bbConnect.se_connecter')}
                onPress={startLogin}
                disabled={!clientNumber.trim() || !password.trim() || Platform.OS === 'web' || nativeMissing}
              />
            )}
          </>
        )}
        <Button title={t('common.cancel')} variant="secondary" onPress={cancel} />
      </ScrollView>
    </>
  );
}
