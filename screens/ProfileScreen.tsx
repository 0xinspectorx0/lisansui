import React, { useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused, useNavigation } from '@react-navigation/native';

import { useAppTheme, COURSES } from '../lib/theme';
import { useApp } from '../lib/AppContext';
import { useMembership } from '../lib/MembershipContext';
import { useAdmin } from '../lib/AdminContext';
import { CourseId } from '../lib/types';
import { STATUS_LABEL, daysLeft } from '../lib/membership';
import {
  AdminButton,
  AdminCard,
  AdminChip,
  AdminConfirm,
  AdminField,
  AdminRow,
  AdminSectionTitle,
  AdminSheet,
} from '../components/admin/ui';
import { CloudStatusBanner, MembershipCta, QuotaList } from '../components/membership/ui';
import { PASSWORD_HINT, passwordTooShort } from '../lib/passwordPolicy';

export const ProfileScreen: React.FC = () => {
  const { colors } = useAppTheme();
  const navigation = useNavigation<any>();
  const focused = useIsFocused();
  const { catalog } = useApp();
  const membership = useMembership();
  const { localUser } = useAdmin();
  const { member, signedIn, isVip, quota, busy, error } = membership;

  const [nameDraft, setNameDraft] = useState('');
  const [cityDraft, setCityDraft] = useState('');
  const [examDraft, setExamDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [editSheet, setEditSheet] = useState(false);
  const [pwSheet, setPwSheet] = useState(false);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNext, setPwNext] = useState('');
  const [confirm, setConfirm] = useState<'signout' | 'delete' | null>(null);
  const [deletePw, setDeletePw] = useState('');

  // Realtime is preferred; polling also keeps an open profile fresh if it is unavailable.
  useEffect(() => {
    if (!signedIn || !focused) return;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'background') void membership.refreshMember();
    }, 5000);
    return () => clearInterval(timer);
  }, [signedIn, focused, membership.refreshMember]);

  useEffect(() => {
    if (member) {
      setNameDraft(member.displayName);
      setCityDraft(member.city);
      setExamDraft(member.exam);
      setNoteDraft(member.note);
    }
  }, [member]);

  const rows = useMemo(
    () =>
      (Object.keys(catalog) as CourseId[]).map(id => ({
        course: COURSES[id].title,
        used: membership.usedFor(id),
        limit: quota.isVip || !quota.enforced ? Infinity : quota.freeTestsPerCourse,
      })),
    [catalog, membership, quota]
  );

  const totalUsed = rows.reduce((s, r) => s + r.used, 0);
  const left = member ? daysLeft(member.vipExpiresAt) : null;
  // Display the duration from the same source that grants the current VIP access.
  const vipPlan = membership.vipSource === 'local-admin' ? localUser.vipPlan : member?.vipPlan;
  const vipExpiry = membership.vipSource === 'local-admin' ? localUser.vipExpiresAt : member?.vipExpiresAt;
  const vipDays = daysLeft(vipExpiry);
  const vipDuration = vipPlan === 'lifetime' ? 'Süresiz VIP'
    : vipDays === null ? 'VIP süresi belirtilmemiş'
      : vipDays >= 0 ? `${vipDays} gün kaldı` : 'VIP süresi dolmuş';
  const privilegedMember = member && member.role !== 'user';
  const goBackSafe = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('MainTabs');
  };

  if (!signedIn) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={styles.header}>
          <Pressable onPress={goBackSafe} hitSlop={10} style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </Pressable>
          <Text style={[styles.title, { color: colors.text }]}>Hesabım</Text>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 34, gap: 12 }} keyboardShouldPersistTaps="handled">
          <CloudStatusBanner />
          <AdminCard style={{ alignItems: 'center', gap: 10, paddingVertical: 22 }}>
            <View style={[styles.avatar, { backgroundColor: colors.surfaceSecondary }]}>
              <Ionicons name="person" size={26} color={colors.textMuted} />
            </View>
            <Text style={{ fontSize: 15, fontWeight: '900', color: colors.text }}>Giriş yapılmamış</Text>
            <Text style={{ fontSize: 12.5, color: colors.textSecondary, textAlign: 'center', lineHeight: 18, maxWidth: 300 }}>
              Bu cihazda {totalUsed > 0 ? `${totalUsed} deneme` : 'henüz deneme'} kayıtlı. Üye olduğunda
              ilerlemeni buluta taşıyabilir, haklarını senkron tutabilirsin.
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4, alignSelf: 'stretch' }}>
              <AdminButton label="Üye ol / Giriş yap" icon="log-in-outline" onPress={() => navigation.navigate('Auth')} flex />
            </View>
          </AdminCard>
          <MembershipCta reason="guest" />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={styles.header}>
        <Pressable onPress={goBackSafe} hitSlop={10} style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="chevron-back" size={18} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Hesabım</Text>
        <Pressable onPress={() => membership.refreshMember()} hitSlop={8}>
          <Ionicons name="sync-outline" size={19} color={colors.primary} />
        </Pressable>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 34, gap: 12 }} keyboardShouldPersistTaps="handled">
        <CloudStatusBanner compact />
        {!!membership.statsSyncError && (
          <View accessibilityRole="alert" style={[styles.note, { backgroundColor: colors.dangerSoft, borderColor: colors.border }]}>
            <Ionicons name="cloud-offline-outline" size={15} color={colors.danger} />
            <Text style={{ flex: 1, fontSize: 12, color: colors.danger }}>İstatistikler henüz kaydedilemedi. {membership.statsSyncError}</Text>
          </View>
        )}
        <AdminCard style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
              <Text style={{ fontSize: 16, fontWeight: '900', color: colors.primary }}>
                {(member!.displayName || 'Ü').slice(0, 1).toLocaleUpperCase('tr-TR')}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15.5, fontWeight: '900', color: colors.text }}>
                {member!.displayName || 'Üye'}
              </Text>
              <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 1 }}>
                {member!.email}
                {member!.city ? ` • ${member!.city}` : ''}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <AdminChip
              label={isVip ? 'VIP' : 'VIP değil'}
              tone={isVip ? 'warning' : 'success'}
              icon={isVip ? 'diamond' : 'person-outline'}
            />
            {isVip && (
              <AdminChip
                label={vipDuration}
                tone={vipPlan !== 'lifetime' && vipDays !== null && vipDays < 0 ? 'danger' : vipPlan !== 'lifetime' && vipDays !== null && vipDays <= 7 ? 'warning' : 'success'}
                compact
              />
            )}
            {privilegedMember && (
              <>
                <AdminChip label={STATUS_LABEL[member!.status]} tone={member!.status === 'active' ? 'success' : 'danger'} compact />
                <AdminChip label={`Rol: ${member!.role}`} tone="info" compact />
              </>
            )}
          </View>
          <View style={styles.miniGrid}>
            <MiniCell label="Deneme" value={String(member!.testsCompleted || 0)} />
            <MiniCell label="Çözülen soru" value={(member!.questionsSolved || 0).toLocaleString('tr-TR')} />
            <MiniCell label="Kayıtlı ders" value={String(Object.keys(member!.courseUsage || {}).length)} />
          </View>
          {privilegedMember && (
            <Text style={{ fontSize: 11, color: colors.textMuted, lineHeight: 16 }}>
              Üye kimliği: {member!.id} — bu kayıt doğrudan Supabase’daki üyelik belgen.
            </Text>
          )}
        </AdminCard>

        {!isVip && <MembershipCta reason={member!.vip && left !== null && left < 0 ? 'expired' : 'none'} />}

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <AdminButton label="Hesabı düzenle" icon="create-outline" onPress={() => setEditSheet(true)} flex />
          <AdminButton label="Parola değiştir" tone="neutral" icon="key-outline" onPress={() => { setPwCurrent(''); setPwNext(''); setPwSheet(true); }} flex />
        </View>

        <AdminSectionTitle label="Test hakların" hint={quota.enforced ? (quota.isVip ? 'VIP: sınır yok' : `Ücretsiz plan: dersten ${quota.freeTestsPerCourse} test`) : 'Hak sınırı kapalı'} />
        <QuotaList rows={rows} />

        {!!error && (
          <View style={[styles.note, { backgroundColor: colors.dangerSoft, borderColor: colors.border }]}>
            <Ionicons name="alert-circle" size={15} color={colors.danger} />
            <Text style={{ flex: 1, fontSize: 12, fontWeight: '700', color: colors.danger, lineHeight: 17 }}>{error}</Text>
          </View>
        )}

        <AdminCard>
          <AdminRow
            compact
            icon="log-out-outline"
            title="Çıkış yap"
            subtitle="Yerel ilerlemen cihazda kalır"
            onPress={() => setConfirm('signout')}
          />
          <AdminRow
            compact
            icon="trash-bin-outline"
            title="Hesabımı sil"
            subtitle="Üyelik belgen Supabase’dan kalıcı olarak silinir"
            right={<Ionicons name="chevron-forward" size={15} color={colors.textMuted} />}
            onPress={() => { setDeletePw(''); setConfirm('delete'); }}
            style={{ borderBottomWidth: 0 }}
          />
        </AdminCard>
      </ScrollView>

      <AdminSheet
        visible={editSheet}
        title="Hesap bilgileri"
        onClose={() => setEditSheet(false)}
        footer={
          <>
            <AdminButton label="Vazgeç" tone="neutral" onPress={() => setEditSheet(false)} flex />
            <AdminButton
              label="Kaydet"
              icon="checkmark"
              disabled={busy}
              onPress={async () => {
                const res = await membership.updateProfile({
                  displayName: nameDraft,
                  city: cityDraft,
                  exam: examDraft,
                  note: noteDraft,
                });
                if (res.ok) setEditSheet(false);
              }}
              flex
            />
          </>
        }
      >
        <AdminField label="Ad soyad" value={nameDraft} onChangeText={setNameDraft} />
        <AdminField label="Şehir" value={cityDraft} onChangeText={setCityDraft} />
        <AdminField
          label="Hazırlandığım sınav"
          value={examDraft}
          onChangeText={setExamDraft}
        />
        <AdminField label="Kısa not" value={noteDraft} onChangeText={setNoteDraft} multiline />
      </AdminSheet>

      <AdminSheet
        visible={pwSheet}
        title="Parola değiştir"
        onClose={() => setPwSheet(false)}
        footer={
          <>
            <AdminButton label="Vazgeç" tone="neutral" onPress={() => setPwSheet(false)} flex />
            <AdminButton
              label="Güncelle"
              icon="key-outline"
              disabled={busy || passwordTooShort(pwNext)}
              onPress={async () => {
                const res = await membership.changePassword(pwCurrent, pwNext);
                if (res.ok) setPwSheet(false);
              }}
              flex
            />
          </>
        }
      >
        <AdminField label="Mevcut parola" value={pwCurrent} onChangeText={setPwCurrent} />
        <AdminField label="Yeni parola" value={pwNext} onChangeText={setPwNext} hint={`${PASSWORD_HINT} — doğrulayıcı cihazda üretilir, buluta hash+tuz yazılır`} multiline={false} />
      </AdminSheet>

      <AdminSheet
        visible={confirm === 'delete'}
        title="Hesabı sil"
        onClose={() => setConfirm(null)}
        footer={
          <>
            <AdminButton label="Vazgeç" tone="neutral" onPress={() => setConfirm(null)} flex />
            <AdminButton
              label="Kalıcı olarak sil"
              tone="danger"
              icon="trash-bin-outline"
              disabled={busy || !deletePw}
              onPress={async () => {
                const res = await membership.deleteAccount(deletePw);
                setConfirm(null);
                if (res.ok) goBackSafe();
              }}
              flex
            />
          </>
        }
      >
        <Text style={{ fontSize: 12.5, color: colors.textSecondary, lineHeight: 18, paddingBottom: 10 }}>
          Üyelik belgen Supabase’dan silinir ve bu cihazda çıkış yapılır. Çalışma geçmişin
          (deneme, favori, hata defteri) cihazda kalmaya devam eder.
        </Text>
        <AdminField label="Onay için parolan" value={deletePw} onChangeText={setDeletePw} />
      </AdminSheet>

      <AdminConfirm
        visible={confirm === 'signout'}
        title="Çıkış yap"
        confirmLabel="Çıkış"
        message="Üyelik belgen bulutta durur, istediğin zaman tekrar giriş yapabilirsin."
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          setConfirm(null);
          await membership.signOut();
        }}
      />
    </SafeAreaView>
  );
};

const MiniCell: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const { colors } = useAppTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.surfaceSecondary, borderRadius: 12, padding: 9 }}>
      <Text style={{ fontSize: 14, fontWeight: '900', color: colors.text }}>{value}</Text>
      <Text style={{ fontSize: 10.5, color: colors.textMuted }}>{label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12 },
  backBtn: { width: 34, height: 34, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 18, fontWeight: '900' },
  avatar: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  miniGrid: { flexDirection: 'row', gap: 8 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 12, borderWidth: 1 },
});
