/** Connexions externes (Binance, Kraken, Enable Banking, Trade Republic, Fortuneo, BoursoBank, import Revolut, Google Gemini IA). */
import { Button, Card, Empty, SectionTitle } from '@/components/ui';
import { C, CONTENT, FONT, useStyles } from '@/constants/theme';
import { deleteGeminiApiKey, getGeminiApiKey } from '@/lib/aiCounsel';
import { confirmAction, notify } from '@/lib/confirm';
import { syncConnection } from '@/lib/connectors';
import { formatDate } from '@/lib/format';
import { connectionSecretKey, deleteSecret } from '@/lib/secure';
import { useStore } from '@/lib/store';
import { PROVIDER_LABELS } from '@/lib/types';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

function makeStyles() {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    content: { padding: 16, paddingBottom: 40, ...CONTENT },
    webWarn: { color: C.warning, fontSize: FONT.sm, lineHeight: 18 },
    connLabel: { color: C.text, fontSize: FONT.lg, fontWeight: '600' },
    connSub: { color: C.textDim, fontSize: FONT.sm, marginTop: 2 },
    connError: { color: C.negative, fontSize: FONT.sm, marginTop: 6 },
    connButtons: { flexDirection: 'row', gap: 8, marginTop: 12 },
    addHint: { color: C.textDim, fontSize: FONT.sm, marginBottom: 10, lineHeight: 18 },
    addNote: { color: C.textFaint, fontSize: FONT.sm, marginTop: 8, lineHeight: 17 },
  });
}

export default function Connections() {
  const styles = useStyles(makeStyles);
  const { t } = useTranslation();
  const router = useRouter();
  const connections = useStore((s) => s.connections);
  const deleteConnection = useStore((s) => s.deleteConnection);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [hasGeminiKey, setHasGeminiKey] = useState(false);

  const refreshGeminiKey = useCallback(() => {
    getGeminiApiKey().then((k) => setHasGeminiKey(Boolean(k)));
  }, []);

  useFocusEffect(refreshGeminiKey);

  const onDeleteGemini = () =>
    confirmAction(
      t('connections.supprimer_titre'),
      t('connections.gemini_supprimer_confirm'),
      async () => {
        await deleteGeminiApiKey();
        setHasGeminiKey(false);
      }
    );

  const onSync = async (id: string) => {
    setSyncing(id);
    try {
      const r = await syncConnection(id);
      notify(t('connections.sync_terminee_titre'), r.warnings.length > 0 ? r.warnings.join('\n') : t('connections.comptes_a_jour'));
    } catch (e: any) {
      notify(t('connections.sync_erreur_titre'), String(e?.message ?? e));
    } finally {
      setSyncing(null);
    }
  };

  const onDelete = (id: string, label: string) =>
    confirmAction(t('connections.supprimer_titre'), t('connections.supprimer_confirm', { label }), async () => {
      await deleteSecret(connectionSecretKey(id));
      deleteConnection(id);
    });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {Platform.OS === 'web' && (
        <Card style={{ borderColor: C.warning }}>
          <Text style={styles.webWarn}>{t('connections.web_warning')}</Text>
        </Card>
      )}

      <SectionTitle>{t('connections.actives')}</SectionTitle>
      {connections.length === 0 && !hasGeminiKey && <Empty text={t('connections.aucune')} />}
      {hasGeminiKey && (
        <Card>
          <Text style={styles.connLabel}>{t('connections.gemini_label')}</Text>
          <Text style={styles.connSub}>{t('connections.gemini_actif')}</Text>
          <View style={styles.connButtons}>
            <Button
              title={t('common.edit')}
              variant="secondary"
              onPress={() => router.push('/ai-settings')}
              style={{ flex: 1 }}
            />
            <Button
              title={t('common.delete')}
              variant="danger"
              onPress={onDeleteGemini}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      )}
      {connections.map((c) => (
        <Card key={c.id}>
          <Text style={styles.connLabel}>{c.label}</Text>
          <Text style={styles.connSub}>
            {PROVIDER_LABELS[c.provider]}
            {c.lastSync ? `  ·  ${t('connections.derniere_synchro', { date: formatDate(c.lastSync) })}` : `  ·  ${t('connections.jamais_synchronise')}`}
          </Text>
          {c.lastError && <Text style={styles.connError}>{c.lastError}</Text>}
          <View style={styles.connButtons}>
            {c.provider === 'revolut' ? (
              // Import de relevés uniquement : pas de synchro en ligne.
              <Button title={t('connections.importer_releve')} onPress={() => router.push('/revolut-import')} style={{ flex: 1 }} />
            ) : c.provider === 'fortuneo' ? (
              // Code SMS à chaque connexion : la « synchro » repasse par l'écran interactif.
              <Button title={t('connections.reconnecter')} onPress={() => router.push({ pathname: '/ft-connect', params: { connectionId: c.id } })} style={{ flex: 1 }} />
            ) : c.provider === 'boursobank' ? (
              // Validation possible dans l'app BoursoBank : la « synchro » repasse par l'écran interactif.
              <Button title={t('connections.reconnecter')} onPress={() => router.push({ pathname: '/bb-connect', params: { connectionId: c.id } })} style={{ flex: 1 }} />
            ) : c.provider === 'traderepublic' ? (
              // 2FA requise : la « synchro » repasse par l'écran interactif.
              <Button title={t('connections.reconnecter')} onPress={() => router.push({ pathname: '/tr-connect', params: { connectionId: c.id } })} style={{ flex: 1 }} />
            ) : (
              <Button title={t('forms.connexion')} onPress={() => onSync(c.id)} loading={syncing === c.id} style={{ flex: 1 }} />
            )}
            {c.provider === 'enablebanking' && (
              <Button title={t('connections.banques')} variant="secondary" onPress={() => router.push({ pathname: '/eb-connect', params: { connectionId: c.id } })} style={{ flex: 1 }} />
            )}
            <Button title={t('common.delete')} variant="danger" onPress={() => onDelete(c.id, c.label)} style={{ flex: 1 }} />
          </View>
        </Card>
      ))}

      <SectionTitle>{t('connections.ajouter_titre')}</SectionTitle>
      <Card>
        <Text style={styles.addHint}>{t('connections.ajouter_hint')}</Text>
        <Button title={t('connections.binance_bouton')} variant="secondary" onPress={() => router.push({ pathname: '/connection-form', params: { provider: 'binance' } })} />
        <Button title={t('connections.kraken_bouton')} variant="secondary" onPress={() => router.push({ pathname: '/connection-form', params: { provider: 'kraken' } })} />
        <Button title={t('connections.tr_bouton')} variant="secondary" onPress={() => router.push('/tr-connect')} />
        <Button title={t('connections.ft_bouton')} variant="secondary" onPress={() => router.push('/ft-connect')} />
        <Button title={t('connections.bb_bouton')} variant="secondary" onPress={() => router.push('/bb-connect')} />
        <Button title={t('connections.eb_bouton')} variant="secondary" onPress={() => router.push('/eb-connect')} />
        <Button title={t('connections.revolut_bouton')} variant="secondary" onPress={() => router.push('/revolut-import')} />
        <Button title={t('connections.gemini_bouton')} variant="secondary" onPress={() => router.push('/ai-settings')} />
        <Text style={styles.addNote}>{t('connections.ajouter_note')}</Text>
      </Card>
    </ScrollView>
  );
}
