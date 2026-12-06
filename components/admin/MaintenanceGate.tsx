import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';

import { useAppTheme } from '../../lib/theme';
import { useMaintenance } from '../../lib/MaintenanceContext';
import { useAdminAccess } from '../../lib/AdminAccessContext';
import { AdminButton } from './ui';

/**
 * Blocks the student-facing app while the admin has maintenance mode on.
 * A verified admin session passes through; sign-in remains reachable during maintenance.
 */
export const AdminMaintenanceGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { colors } = useAppTheme();
  const navigation = useNavigation<any>();
  const { config, error, refresh } = useMaintenance();
  const { allowed } = useAdminAccess();

  if (allowed || (config && !config.enabled)) return <>{children}</>;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.body}>
        <View style={[styles.iconWrap, { backgroundColor: colors.warningSoft }]}>
          <Ionicons name="construct" size={30} color={colors.warning} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>
          {config ? (config.title || 'Bakım modu') : 'Bağlantı kontrol ediliyor'}
        </Text>
        <Text style={[styles.message, { color: colors.textSecondary }]}>
          {config ? config.message : error ? 'Bakım durumu alınamadı. Bağlantınızı kontrol edip tekrar deneyin.' : 'Uygulama durumu kontrol ediliyor.'}
        </Text>
        {!config && error && <AdminButton label="Tekrar dene" icon="refresh" onPress={() => void refresh()} />}
        <View style={styles.actions}>
          <AdminButton
            label="Üye girişi"
            icon="person-outline"
            onPress={() => navigation.navigate('Auth', { mode: 'giris' })}
            flex
          />
          <AdminButton
            label="Üye ol"
            icon="person-add-outline"
            tone="neutral"
            onPress={() => navigation.navigate('Auth', { mode: 'uye-ol' })}
            flex
          />
        </View>
        <Text style={[styles.kicker, { color: colors.textMuted }]}>
          Kaydedilmiş çalışmaların korunur. Bitirilmemiş bir test kaydedilmemiş olabilir.
        </Text>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: { fontSize: 20, fontWeight: '900', textAlign: 'center' },
  message: { fontSize: 13.5, lineHeight: 20, textAlign: 'center', maxWidth: 330 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 14, width: '100%', maxWidth: 320 },
  kicker: { fontSize: 11.5, textAlign: 'center', marginTop: 10, lineHeight: 16, maxWidth: 300 },
});
