/**
 * Connexion Fortuneo (API non officielle). Flux : identifiant + mot de passe → code SMS
 * (Fortuneo l'exige à chaque connexion) → récupération des comptes → choix des comptes à suivre
 * → import. L'identifiant est mémorisé chiffré ; le mot de passe seulement si l'utilisateur le
 * demande. Le choix des comptes est conservé pour les reconnexions.
 */
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Card, Checkbox, Field, SectionTitle } from '@/components/ui';
import { C, CONTENT, FONT, TABULAR, useStyles } from '@/constants/theme';
import { notify } from '@/lib/confirm';
import { loadCredentials, persistExternalAccounts } from '@/lib/connectors';
import {
  ftBuildAccounts,
  ftFetchPortfolio,
  ftSendSms,
  ftStartLogin,
  ftSubmitSms,
  type FtScaHandle,
  type FtSession,
} from '@/lib/connectors/fortuneo';
import type { ExternalAccount } from '@/lib/connectors/types';
import { formatEur } from '@/lib/format';
import { connectionSecretKey, setSecret } from '@/lib/secure';
import { useStore } from '@/lib/store';
import { ACCOUNT_TYPE_LABELS } from '@/lib/types';

type Phase = 'login' | 'sms' | 'verifying' | 'fetching' | 'pick';

interface FtCredentials {
  accessCode: string;
  /** Présent seulement si l'utilisateur a demandé à le mémoriser. */
  password?: string;
  /** `externalId` des comptes décochés (non suivis). */
  excluded?: string[];
}

function makeStyles() {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: 16, paddingBottom: 40, ...CONTENT },
    warn: { color: C.warning, fontSize: FONT.sm, lineHeight: 18 },
    err: { color: C.negative, fontSize: FONT.sm, lineHeight: 18 },
    note: { color: C.textDim, fontSize: FONT.sm, lineHeight: 18, marginBottom: 8 },
    status: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    statusText: { flex: 1, color: C.text, fontSize: FONT.md, lineHeight: 20 },
    accountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    accountValue: { color: C.textDim, fontSize: FONT.sm, ...TABULAR },
  });
}

/** Valeur affichée dans le sélecteur : liquidités + lignes. */
function accountValue(a: ExternalAccount): number {
  return (a.cashBalanceEur ?? 0) + a.holdings.reduce((s, h) => s + h.quantity * h.unitPriceEur, 0);
}

export default function FtConnect() {
  const styles = useStyles(makeStyles);
  const { t } = useTranslation();
  const { connectionId } = useLocalSearchParams<{ connectionId?: string }>();
  const router = useRouter();
  useStore((s) => s.privacyMode);
  const upsertConnection = useStore((s) => s.upsertConnection);
  const connections = useStore((s) => s.connections);
  // Comptes Fortuneo déjà couverts par Enable Banking (DSP2) : courant/livrets décochés par défaut.
  const coveredByEb = useStore((s) =>
    s.accounts.some(
      (a) =>
        /fortuneo/i.test(a.institution ?? '') &&
        s.connections.some((c) => c.id === a.connectionId && c.provider === 'enablebanking')
    )
  );

  const existingConn = connections.find(
    (c) => c.provider === 'fortuneo' && (connectionId ? c.id === connectionId : true)
  );

  const [accessCode, setAccessCode] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [excludedSaved, setExcludedSaved] = useState<string[] | null>(null);
  const [smsCode, setSmsCode] = useState('');
  const [phase, setPhase] = useState<Phase | null>(null);
  const [handle, setHandle] = useState<FtScaHandle | null>(null);
  const [accounts, setAccounts] = useState<ExternalAccount[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!existingConn) return;
    loadCredentials<FtCredentials>(existingConn.id).then((c) => {
      if (!c) return;
      setAccessCode(c.accessCode);
      if (c.password) {
        setPassword(c.password);
        setRemember(true);
      }
      setExcludedSaved(c.excluded ?? []);
    });
  }, [existingConn?.id]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
    };
  }, []);

  const fail = (e: any) => {
    if (!cancelledRef.current) notify(t('ftConnect.connexion_impossible'), String(e?.message ?? e));
  };

  /** Session ouverte : lecture des comptes, puis choix des comptes à suivre. */
  const fetchAccounts = async (session: FtSession) => {
    setPhase('fetching');
    const snapshot = await ftFetchPortfolio(session);
    if (cancelledRef.current) return;
    const built = ftBuildAccounts(snapshot);
    if (built.length === 0) throw new Error(t('ftConnect.aucun_compte'));
    const excluded = new Set(
      excludedSaved ??
        (coveredByEb ? built.filter((a) => a.type === 'courant' || a.type === 'livret').map((a) => a.externalId) : [])
    );
    setAccounts(built);
    setWarnings(snapshot.warnings);
    setSelected(new Set(built.map((a) => a.externalId).filter((id) => !excluded.has(id))));
    setHandle(null);
    setPhase('pick');
  };

  const startLogin = async () => {
    cancelledRef.current = false;
    setPhase('login');
    try {
      const r = await ftStartLogin(accessCode, password);
      if (cancelledRef.current) return;
      if (r.status === 'ok') {
        await fetchAccounts(r.session);
        return;
      }
      await ftSendSms(r.handle);
      if (cancelledRef.current) return;
      setHandle(r.handle);
      setSmsCode('');
      setPhase('sms');
    } catch (e: any) {
      fail(e);
      setPhase(null);
    }
  };

  const submitSms = async () => {
    if (!handle) return;
    setPhase('verifying');
    try {
      const session = await ftSubmitSms(handle, smsCode);
      if (cancelledRef.current) return;
      await fetchAccounts(session);
    } catch (e: any) {
      fail(e);
      // Code refusé : on reste sur la saisie (Fortuneo autorise quelques essais).
      setPhase(handle ? 'sms' : null);
    }
  };

  const resendSms = async () => {
    if (!handle) return;
    try {
      await ftSendSms(handle);
      notify(t('ftConnect.sms_renvoye_titre'), t('ftConnect.sms_renvoye_texte'));
    } catch (e: any) {
      notify(t('ftConnect.echec'), String(e?.message ?? e));
    }
  };

  const importSelection = async () => {
    try {
      // Connexion créée après un login réussi seulement.
      const conn = existingConn ?? upsertConnection({ provider: 'fortuneo', label: 'Fortuneo' });
      const excluded = accounts.map((a) => a.externalId).filter((id) => !selected.has(id));
      await setSecret(
        connectionSecretKey(conn.id),
        JSON.stringify({
          accessCode: accessCode.trim(),
          ...(remember ? { password } : {}),
          excluded,
        } satisfies FtCredentials)
      );
      const chosen = accounts.filter((a) => selected.has(a.externalId));
      persistExternalAccounts(conn, { accounts: chosen, warnings });
      const positions = chosen.reduce((n, a) => n + a.holdings.length, 0);
      notify(
        t('ftConnect.connecte_titre'),
        warnings.length > 0
          ? t('ftConnect.import_avertissements', { warnings: warnings.slice(0, 3).join(' · ') })
          : t('ftConnect.import_ok', { accounts: chosen.length, positions })
      );
      router.back();
    } catch (e: any) {
      notify(t('ftConnect.echec'), String(e?.message ?? e));
    }
  };

  const cancel = () => {
    if (phase) {
      cancelledRef.current = true;
      setHandle(null);
      setPhase(null);
    } else {
      router.back();
    }
  };

  const toggle = (id: string, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const busy = phase === 'login' || phase === 'verifying' || phase === 'fetching';
  const formLocked = phase !== null;

  return (
    <>
      <Stack.Screen options={{ title: 'Fortuneo' }} />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card style={{ borderColor: C.warning }}>
          <Text style={styles.warn}>{t('ftConnect.avertissement')}</Text>
        </Card>

        {Platform.OS === 'web' && (
          <Card style={{ borderColor: C.negative }}>
            <Text style={styles.err}>{t('ftConnect.indisponible_web')}</Text>
          </Card>
        )}

        {phase !== 'pick' && (
          <Card>
            <Field
              label={t('ftConnect.identifiant')}
              value={accessCode}
              onChangeText={setAccessCode}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="number-pad"
              editable={!formLocked}
            />
            <Field
              label={t('ftConnect.mot_de_passe')}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              editable={!formLocked}
            />
            <Checkbox label={t('ftConnect.memoriser')} value={remember} onChange={setRemember} />
          </Card>
        )}

        {phase === 'sms' && handle && (
          <Card>
            <Text style={styles.note}>{t('ftConnect.sms_envoye', { phone: handle.media.masked })}</Text>
            <Field
              label={t('ftConnect.code_sms')}
              value={smsCode}
              onChangeText={setSmsCode}
              keyboardType="number-pad"
              autoComplete="sms-otp"
              textContentType="oneTimeCode"
              maxLength={8}
            />
            <Button title={t('ftConnect.valider_code')} onPress={submitSms} disabled={smsCode.trim().length < 4} />
            <Button title={t('ftConnect.renvoyer_sms')} variant="secondary" onPress={resendSms} style={{ marginTop: 8 }} />
          </Card>
        )}

        {busy && (
          <Card>
            <View style={styles.status}>
              <ActivityIndicator color={C.accent} size="small" />
              <Text style={styles.statusText}>
                {phase === 'fetching' ? t('ftConnect.etape_recuperation') : t('ftConnect.etape_login')}
              </Text>
            </View>
          </Card>
        )}

        {phase === 'pick' && (
          <>
            <SectionTitle>{t('ftConnect.comptes_titre')}</SectionTitle>
            <Card>
              <Text style={styles.note}>{t('ftConnect.comptes_note')}</Text>
              {coveredByEb && excludedSaved === null && <Text style={styles.note}>{t('ftConnect.comptes_eb_note')}</Text>}
              {accounts.map((a) => (
                <View key={a.externalId} style={styles.accountRow}>
                  <View style={{ flex: 1 }}>
                    <Checkbox
                      label={`${a.name} · ${ACCOUNT_TYPE_LABELS[a.type]}`}
                      value={selected.has(a.externalId)}
                      onChange={(v) => toggle(a.externalId, v)}
                    />
                  </View>
                  <Text style={styles.accountValue}>{formatEur(accountValue(a))}</Text>
                </View>
              ))}
            </Card>
            <Button title={t('ftConnect.importer')} onPress={importSelection} disabled={selected.size === 0} />
          </>
        )}

        {phase === null && (
          <Button
            title={t('ftConnect.se_connecter')}
            onPress={startLogin}
            disabled={!accessCode.trim() || !password}
          />
        )}
        <Button title={t('common.cancel')} variant="secondary" onPress={cancel} />
      </ScrollView>
    </>
  );
}
