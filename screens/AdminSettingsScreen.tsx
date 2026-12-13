import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useNavigation } from '@react-navigation/native';
import { useAppTheme } from '../lib/theme';
import { readLockState } from '../lib/contentSeed';
import {
  describeCopyPlan,
  LEGACY_SOURCE,
  planCopy,
  runCopy,
  sourceBase,
  type CopyPlan,
  type CopyProgress,
  type CopyResult,
} from '../lib/contentCopy';
import { useAdmin } from '../lib/AdminContext';
import { useMaintenance } from '../lib/MaintenanceContext';
import { isValidExamDate, useExamDate } from '../lib/ExamDateContext';
import { formatRecoverySummary } from '../lib/localRecovery';
import { COURSES } from '../lib/theme';
import { useApp } from '../lib/AppContext';
import { ThemePreference } from '../lib/theme';
import {
  AdminButton,
  AdminCard,
  AdminChip,
  AdminConfirm,
  AdminField,
  AdminRow,
  AdminScaffold,
  AdminSectionTitle,
  AdminSegmented,
  AdminSheet,
  AdminStepper,
  AdminToggle,
} from '../components/admin/ui';
import { AdminGate } from '../components/admin/AdminGate';

export const AdminSettingsScreen: React.FC = () => {
  const { colors } = useAppTheme();
  const navigation = useNavigation<any>();
  const admin = useAdmin();
  const app = useApp();
  const { settings, patchSettings } = admin;
  const maintenance = useMaintenance();
  const [maintenanceDraft, setMaintenanceDraft] = useState({ enabled: false, title: '', message: '' });
  const [maintenanceDirty, setMaintenanceDirty] = useState(false);
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);
  const [maintenanceNotice, setMaintenanceNotice] = useState<string | null>(null);
  React.useEffect(() => {
    if (maintenance.config && !maintenanceDirty) setMaintenanceDraft(maintenance.config);
  }, [maintenance.config?.enabled, maintenance.config?.title, maintenance.config?.message, maintenanceDirty]);
  const saveMaintenance = async () => {
    setMaintenanceBusy(true);
    setMaintenanceNotice(null);
    const ok = await maintenance.save(maintenanceDraft);
    setMaintenanceBusy(false);
    if (ok) { setMaintenanceDirty(false); setMaintenanceNotice('Bakım ayarı tüm cihazlar için kaydedildi.'); }
  };
  const editMaintenance = (patch: Partial<typeof maintenanceDraft>) => {
    setMaintenanceDraft(prev => ({ ...prev, ...patch }));
    setMaintenanceDirty(true);
    setMaintenanceNotice(null);
  };

  const examCalendar = useExamDate();
  const cloudExamDateLoaded = examCalendar.config !== null;
  const cloudExamDate = examCalendar.config?.examDateOverride ?? null;
  const [examDateDraft, setExamDateDraft] = useState('');
  const [examDateDirty, setExamDateDirty] = useState(false);
  const [examDateBusy, setExamDateBusy] = useState(false);
  const [examDateNotice, setExamDateNotice] = useState<string | null>(null);
  const [examDateInputError, setExamDateInputError] = useState<string | null>(null);
  const examDateSaving = React.useRef(false);
  const examDateEditVersion = React.useRef(0);
  React.useEffect(() => {
    // Another admin's changes update an untouched form, but never erase a draft.
    if (cloudExamDateLoaded && !examDateDirty) setExamDateDraft(cloudExamDate || '');
  }, [cloudExamDate, cloudExamDateLoaded, examDateDirty]);
  const editExamDate = (value: string) => {
    ++examDateEditVersion.current;
    setExamDateDraft(value);
    setExamDateDirty(true);
    setExamDateNotice(null);
    setExamDateInputError(null);
  };
  const saveExamDate = async () => {
    // A ref closes the small gap before the disabled button is re-rendered.
    if (examDateSaving.current) return;
    const next = examDateDraft.trim();
    setExamDateNotice(null);
    if (next && !isValidExamDate(next)) {
      setExamDateInputError('Geçerli bir tarih girin (ör. 2027-07-18).');
      return;
    }
    const editVersion = examDateEditVersion.current;
    setExamDateInputError(null);
    examDateSaving.current = true;
    setExamDateBusy(true);
    try {
      const ok = await examCalendar.save(next || null);
      if (!ok) return;
      if (examDateEditVersion.current === editVersion) {
        setExamDateDraft(next);
        setExamDateDirty(false);
        setExamDateNotice(
          next
            ? `Sınav tarihi (${next}) tüm cihazlar için kaydedildi.`
            : 'Genel sınav tarihi kaldırıldı; cihazlar kendi sınav seçimlerine dönecek.'
        );
      } else {
        // The first value reached the cloud, but a newer keystroke is still a draft.
        setExamDateNotice('Önceki tarih buluta kaydedildi. Son düzenlemenizi de ayrıca kaydedin.');
      }
    } finally {
      examDateSaving.current = false;
      setExamDateBusy(false);
    }
  };

  const membershipPolicy = settings.membership;

  const [dataSheet, setDataSheet] = useState<'export' | 'import' | null>(null);
  const [importDraft, setImportDraft] = useState('');
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'content' | 'all' | 'recover' | null>(null);
  const recoveryPlan = React.useMemo(() => admin.localRecoveryPlan(), [admin, admin.state]);
  const [recoverBusy, setRecoverBusy] = useState<{ done: number; total: number } | null>(null);
  const [recoverResult, setRecoverResult] = useState<string | null>(null);
  /** Web: tüm yönetim verisini (içerik kopyası dahil) dosya olarak indirir. */
  const downloadBackup = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      setDataSheet('export');
      return;
    }
    const blob = new Blob([admin.exportJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kpss-panel-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  /* eski projeden içerik kopyalama (terminal gerekmez) */
  const [copySrc, setCopySrc] = useState(LEGACY_SOURCE.url);
  const [copyPlan, setCopyPlan] = useState<CopyPlan | null>(null);
  const [copyBusy, setCopyBusy] = useState<'plan' | 'run' | null>(null);
  const [copyProgress, setCopyProgress] = useState<CopyProgress | null>(null);
  const [copyResult, setCopyResult] = useState<CopyResult | null>(null);
  const [copySkip, setCopySkip] = useState(true);

  const doCopyPlan = async () => {
    setCopyBusy('plan');
    setCopyPlan(null);
    setCopyResult(null);
    setCopyProgress(null);
    const p = await planCopy(copySrc.trim());
    setCopyPlan(p);
    setCopyBusy(null);
  };

  const doCopyRun = async () => {
    if (!copyPlan) return;
    setCopyBusy('run');
    setCopyResult(null);
    const r = await runCopy(copyPlan, {
      concurrency: 4,
      skipExisting: copySkip,
      onProgress: pr => setCopyProgress(pr),
    });
    setCopyResult(r);
    setCopyBusy(null);
    // içerik yazıldıysa kilit rozeti bayatlamış olabilir — doğrudan tekrar oku
    setLockState(await readLockState());
  };

  const [lockState, setLockState] = useState<'open' | 'locked' | 'unknown'>('unknown');

  return (
    <AdminScaffold
      title="Uygulama Ayarları"
      subtitle="Duyuru, bakım, VIP politikası, varsayılanlar ve veri"
      icon="settings-outline"
      right={
        <AdminChip
          label={!maintenance.config ? 'Bağlantı yok' : maintenance.config.enabled ? 'Bakımda' : 'Yayında'}
          tone={!maintenance.config ? 'warning' : maintenance.config.enabled ? 'danger' : 'success'}
          compact
        />
      }
    >
      <AdminGate>
        {/* Maintenance */}
        <AdminSectionTitle
          label="Bakım modu"
          hint="Açıksa uygulama içeriğe kilitlenir; yönetici girişi yapmış olanlar paneli kullanmaya devam eder."
        />
        <AdminCard>
          <AdminToggle
            icon="construct-outline"
            label="Bakım modunu aç"
            description="Yalnızca doğrulanmış yöneticiler devam edebilir. Değişikliği kaydetmeniz gerekir."
            value={maintenanceDraft.enabled}
            onValueChange={v => editMaintenance({ enabled: v })}
          />
          <AdminField
            label="Bakım başlığı"
            value={maintenanceDraft.title}
            onChangeText={t => editMaintenance({ title: t })}
          />
          <AdminField
            label="Bakım mesajı"
            value={maintenanceDraft.message}
            onChangeText={t => editMaintenance({ message: t })}
            multiline
          />
          <AdminButton label={maintenanceBusy ? 'Kaydediliyor…' : 'Bakım ayarını kaydet'} icon="cloud-upload-outline" disabled={maintenanceBusy || !maintenanceDirty || !maintenance.config} onPress={() => void saveMaintenance()} />
          {!!maintenanceNotice && <Text style={{ color: colors.success, fontSize: 12 }}>{maintenanceNotice}</Text>}
          {!!maintenance.error && <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 12 }}>Bakım ayarı eşitlenemedi: {maintenance.error}</Text>}
          {!maintenance.config && <AdminButton label="Bağlantıyı yeniden dene" tone="neutral" onPress={() => void maintenance.refresh()} />}
        </AdminCard>

        {/* Announcement */}
        <AdminSectionTitle label="Duyuru şeridi" hint="Ana ekranın en üstünde gösterilir" />
        <AdminCard>
          <AdminToggle
            icon="megaphone-outline"
            label="Duyurayı göster"
            value={settings.announcement.enabled}
            onValueChange={v => patchSettings({ announcement: { ...settings.announcement, enabled: v } })}
          />
          <AdminSegmented
            label="Ton"
            value={settings.announcement.tone}
            onChange={id =>
              patchSettings({
                announcement: { ...settings.announcement, tone: id as 'info' | 'warning' | 'success' },
              })
            }
            options={[
              { id: 'info', label: 'Bilgi' },
              { id: 'warning', label: 'Uyarı' },
              { id: 'success', label: 'Müjde' },
            ]}
          />
          <AdminField
            label="Metin"
            value={settings.announcement.text}
            onChangeText={t => patchSettings({ announcement: { ...settings.announcement, text: t } })}
            multiline
            placeholder="Örn: Güncel Bilgiler 2026 özeti eklendi."
          />
        </AdminCard>

        {/* VIP policy */}
        <AdminSectionTitle
          label="VIP politikası"
          hint="Kapıları açtığında ilgili bölüm yalnızca VIP profiller için çalışır. Bu cihazın profili panelin kullanıcılar bölümünden VIP yapılabilir."
        />
        <AdminCard>
          <AdminToggle
            icon="ribbon-outline"
            label="Karma deneme VIP’e özel"
            value={settings.vipGates.karmaExam}
            onValueChange={v => patchSettings({ vipGates: { ...settings.vipGates, karmaExam: v } })}
          />
          <AdminToggle
            icon="bulb-outline"
            label="Hap bilgiler VIP’e özel"
            value={settings.vipGates.tips}
            onValueChange={v => patchSettings({ vipGates: { ...settings.vipGates, tips: v } })}
          />
          <AdminToggle
            icon="refresh-outline"
            label="Tekrarım (hata defteri) VIP’e özel"
            value={settings.vipGates.review}
            onValueChange={v => patchSettings({ vipGates: { ...settings.vipGates, review: v } })}
          />
          <AdminToggle
            icon="stats-chart-outline"
            label="Odak & Net istatistikleri VIP’e özel"
            value={settings.vipGates.focus}
            onValueChange={v => patchSettings({ vipGates: { ...settings.vipGates, focus: v } })}
          />
          <AdminStepper
            label="Deneme süresi"
            description="Yeni kullanıcılara tanınan ücretsiz VIP gün sayısı."
            value={settings.vipTrialDays}
            min={0}
            max={90}
            onChange={v => patchSettings({ vipTrialDays: v })}
            suffix="gün"
          />
        </AdminCard>

        {/* Membership policy */}
        <AdminSectionTitle
          label="Üyelik & test limiti"
          hint="Üye olmayan (ve ücretsiz üye) her dersten yalnızca belirlenen sayıda test çözer. Tüm üyelik kayıtları Supabase’dadır."
        />
        <AdminCard>
          <AdminToggle
            icon="lock-closed-outline"
            label="Limit uygulansın"
            description="Kapatırsan herkes sınırsız çözer. Supabase kurallarını dağıtmadan önce geçici kaçış kapısı."
            value={membershipPolicy.enforce}
            onValueChange={v =>
              patchSettings({ membership: { ...membershipPolicy, enforce: v } })
            }
          />
          <AdminStepper
            label="Ücretsiz test / ders"
            description="Ders başına çözülebilen test sayısı. Tarih için 1, Türkçe için 1 ayrı hak tanınır."
            value={membershipPolicy.freeTestsPerCourse}
            min={0}
            max={20}
            onChange={v =>
              patchSettings({
                membership: { ...membershipPolicy, freeTestsPerCourse: v },
              })
            }
            suffix="test"
          />
          <AdminToggle
            icon="cloud-outline"
            label="VIP durumu Supabase’dan okunsun"
            description="Açıkken üyelik belgesindeki `vip`/`vipPlan`/`vipExpiresAt` esas alınır. Kapatırsan yalnızca bu cihazın yerel etiketi geçerli."
            value={membershipPolicy.cloudVip}
            onValueChange={v => patchSettings({ membership: { ...membershipPolicy, cloudVip: v } })}
          />
          <AdminToggle
            icon="people-outline"
            label="Panel listesi Supabase üyelerini göstersin"
            description="Kullanıcılar ekranı demo kayıtlar yerine `memberships` koleksiyonundaki gerçek belgeleri listeler."
            value={membershipPolicy.cloudMembers}
            onValueChange={v =>
              patchSettings({ membership: { ...membershipPolicy, cloudMembers: v } })
            }
          />
          <AdminStepper
            label="Yeni kayıt deneme VIP"
            description="Kaydolacak üyelere tanınacak gün sayısı (0 = deneme yok)."
            value={membershipPolicy.defaultTrialDays}
            min={0}
            max={90}
            onChange={v =>
              patchSettings({ membership: { ...membershipPolicy, defaultTrialDays: v } })
            }
            suffix="gün"
          />
          <AdminToggle
            icon="hourglass-outline"
            label="Kayıtlar onay beklesin"
            description="Yeni üyeler `pending` durumunda oluşur; sen onaylayana kadar erişim kısıtlı kalır."
            value={membershipPolicy.requireApproval}
            onValueChange={v =>
              patchSettings({ membership: { ...membershipPolicy, requireApproval: v } })
            }
          />
          <AdminRow
            icon="person-badge-outline"
            title="Üyelik paneli"
            subtitle="Üye oluştur, düzenle, plan/rol değiştir, sil — doğrudan Supabase’e yazar · onay kuralı meta/membership_policy belgesinde durur"
            onPress={() => navigation.navigate('AdminMembership')}
            badge={membershipPolicy.cloudMembers ? 'bulut' : 'yerel'}
          />
        </AdminCard>

        {/* Eski projeden kopyala */}
        <AdminSectionTitle
          label="Eski projeden içeriği kopyala"
          hint="Canlı Supabase’daki courses/{ders}/topics/{konu} ve daily_tips/main belgelerini fields bloğu dönüştürülmeden bu projeye kopyalar. Kaynak anonim okunur, hedef yazımı içerik penceresi açıkken çalışır — terminal/script gerekmez."
        />
        <AdminCard>
          <AdminField
            label="Kaynak proje kimliği"
            value={copySrc}
            onChangeText={setCopySrc}
            autoCapitalize="none"
            maxLength={64}
            placeholder="kpss-asistani"
            hint={`Kök öneki otomatik denenir: artifacts/<proje>/public/data → veritabanı kökü. ${
              copyPlan ? `kaynak: ${sourceBase(copyPlan.source)}` : ''
            }`}
          />
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
            <AdminButton
              small
              flex
              tone="ghost"
              icon="refresh"
              label={copyBusy === 'plan' ? 'Taranıyor…' : 'Kaynağı tara'}
              disabled={copyBusy !== null}
              onPress={() => void doCopyPlan()}
            />
            <AdminButton
              small
              flex
              icon="copy-outline"
              label={copyBusy === 'run' ? 'Kopyalanıyor…' : 'Bu projeye kopyala'}
              disabled={copyBusy !== null || !copyPlan || !!copyPlan?.error}
              onPress={() => void doCopyRun()}
            />
          </View>
          <AdminToggle
            icon="download-outline"
            label="Var olanları atla"
            description="Açıkken hedefte belgesi bulunan konu/ders yeniden yazılmaz (yarıda kesilen işi devam ettirmek için ideal). Kapatırsan kaynak neyse o yazılır."
            value={copySkip}
            onValueChange={setCopySkip}
          />
          {copyPlan?.error ? (
            <Text style={{ fontSize: 11.5, color: colors.danger, lineHeight: 17 }}>
              {copyPlan.error}
            </Text>
          ) : null}
          {copyPlan && !copyPlan.error ? (
            <Text style={{ fontSize: 11.5, color: colors.textSecondary, lineHeight: 17 }}>
              {describeCopyPlan(copyPlan)}
              {copyPlan.notes.length ? ` • ${copyPlan.notes.join(' • ')}` : ''}
            </Text>
          ) : null}
          {copyProgress && copyBusy === 'run' ? (
            <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 4 }}>
              {copyProgress.done}/{copyProgress.total} • {copyProgress.questions} soru •{' '}
              {copyProgress.current}
            </Text>
          ) : null}
          {copyResult ? (
            <Text
              style={{
                fontSize: 11.5,
                color: copyResult.failed.length ? colors.danger : colors.success,
                lineHeight: 17,
                marginTop: 4,
              }}
            >
              {copyResult.copied} belge kopyalandı • {copyResult.questions} soru
              {copyResult.skipped ? ` • ${copyResult.skipped} atlandı` : ''}
              {copyResult.failed.length ? ` • ${copyResult.failed.length} hata` : ''}
            </Text>
          ) : null}
          {copyResult?.failed.length ? (
            <View
              style={{
                padding: 8,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surfaceSecondary,
                marginBottom: 4,
              }}
            >
              {copyResult.failed.slice(0, 6).map(f => (
                <Text key={f} style={{ fontSize: 10.5, color: colors.danger, lineHeight: 15 }}>
                  – {f}
                </Text>
              ))}
              {copyResult.failed.length > 6 ? (
                <Text style={{ fontSize: 10.5, color: colors.textMuted }}>
                  … ve {copyResult.failed.length - 6} satır daha. “Var olanları atla” açıkken
                  düğmeye tekrar basarsan yalnız eksikler yazılır.
                </Text>
              ) : null}
            </View>
          ) : null}
          {lockState === 'locked' ? (
            <Text style={{ fontSize: 11, color: colors.warning, lineHeight: 16 }}>
              meta/content_lock var → içerik yazma kapalı; kopyalama reddedilir. Kilidi
              Console’dan kaldır (belgeyi sil), kopyala, sonra tekrar oluştur.
            </Text>
          ) : null}
        </AdminCard>

        {/* Feature flags */}
        <AdminSectionTitle label="Özellikler" hint="Kapattığın an uygulama o öğeyi gizler/uygulamaz" />
        <AdminCard>
          <AdminToggle
            icon="flame-outline"
            label="Gün serisi (streak)"
            value={settings.featureFlags.streak}
            onValueChange={v => patchSettings({ featureFlags: { ...settings.featureFlags, streak: v } })}
          />
          <AdminToggle
            icon="heart-outline"
            label="Favori soru kaydetme"
            value={settings.featureFlags.favorites}
            onValueChange={v => patchSettings({ featureFlags: { ...settings.featureFlags, favorites: v } })}
          />
          <AdminToggle
            icon="alert-circle-outline"
            label="Hata defterine yazma"
            description="Kapatınca yanlışlar tekrar listesine eklenmez."
            value={settings.featureFlags.mistakes}
            onValueChange={v => patchSettings({ featureFlags: { ...settings.featureFlags, mistakes: v } })}
          />
          <AdminToggle
            icon="checkmark-done-outline"
            label="Konu ‘çalıştım’ işareti"
            value={
              settings.featureFlags.topicProgress
            }
            onValueChange={v =>
              patchSettings({ featureFlags: { ...settings.featureFlags, topicProgress: v } })
            }
          />
          <AdminToggle
            icon="person-add-outline"
            label="Yeni hesap açılışı"
            description="Kapalıyken panelde yeni kullanıcı kaydı oluşturulamaz."
            value={settings.registrationOpen}
            onValueChange={v => patchSettings({ registrationOpen: v })}
          />
        </AdminCard>

        {/* Global exam calendar */}
        <AdminSectionTitle
          label="Sınav tarihi (tüm cihazlar)"
          hint="Ana ekrandaki geri sayımın ortak Supabase takvimi"
        />
        <AdminCard>
          <AdminField
            label="Genel sınav tarihi"
            value={examDateDraft}
            onChangeText={editExamDate}
            autoCapitalize="none"
            maxLength={10}
            placeholder="2027-07-18"
            hint="yyyy-aa-gg biçiminde yazıp kaydedin. Alanı boş bırakıp kaydederseniz her kullanıcı kendi sınav seçimine döner."
          />
          <View style={styles.dataRow}>
            <AdminButton
              small
              flex
              icon="cloud-upload-outline"
              label={examDateBusy ? 'Kaydediliyor…' : 'Sınav tarihini kaydet'}
              disabled={examDateBusy || !examDateDirty || !cloudExamDateLoaded}
              onPress={() => void saveExamDate()}
            />
            <AdminButton
              small
              tone="neutral"
              icon="close-outline"
              label="Alanı temizle"
              disabled={examDateBusy || !examDateDraft}
              onPress={() => editExamDate('')}
            />
          </View>
          <Text style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 17 }}>
            {cloudExamDateLoaded
              ? cloudExamDate
                ? `Buluttaki ortak tarih: ${cloudExamDate}`
                : 'Bulutta genel tarih yok; kullanıcıların sınav seçimi kullanılıyor.'
              : 'Ortak takvim okunuyor…'}
          </Text>
          {!!examDateNotice && (
            <Text testID="exam-date-notice" style={{ color: colors.success, fontSize: 12, lineHeight: 17 }}>
              {examDateNotice}
            </Text>
          )}
          {!!examDateInputError && (
            <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 12, lineHeight: 17 }}>
              {examDateInputError}
            </Text>
          )}
          {!!examCalendar.error && (
            <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 12, lineHeight: 17 }}>
              Sınav tarihi eşitlenemedi: {examCalendar.error}
            </Text>
          )}
          {!cloudExamDateLoaded && (
            <>
              <Text style={{ color: colors.warning, fontSize: 11.5, lineHeight: 17 }}>
                Supabase’de 0016_global_exam_date.sql migration’ı uygulanmış olmalıdır.
              </Text>
              <AdminButton
                small
                tone="neutral"
                icon="refresh-outline"
                label="Ortak takvimi yeniden oku"
                onPress={() => void examCalendar.refresh()}
              />
            </>
          )}
        </AdminCard>

        {/* Defaults */}
        <AdminSectionTitle
          label="Varsayılanlar"
          hint="Kullanıcı kendi ayarını değiştirmediği sürece bu değerler geçerli"
        />
        <AdminCard>
          <AdminSegmented
            label="Uygulama teması"
            value={settings.defaultTheme}
            onChange={id => patchSettings({ defaultTheme: id as ThemePreference })}
            options={[
              { id: 'system', label: 'Sistem' },
              { id: 'light', label: 'Açık' },
              { id: 'dark', label: 'Koyu' },
            ]}
          />
          <AdminStepper
            label="Günlük hedef"
            value={settings.dailyGoalDefault}
            min={10}
            max={500}
            step={10}
            onChange={v => patchSettings({ dailyGoalDefault: v })}
            suffix="soru"
          />
          <AdminStepper
            label="Test başına soru"
            description="Konu testlerinin bölünme büyüklüğü."
            value={settings.quizDefaults.questionCount}
            min={5}
            max={100}
            step={5}
            onChange={v =>
              patchSettings({ quizDefaults: { ...settings.quizDefaults, questionCount: v } })
            }
          />
          <Text style={{ fontSize: 12, color: colors.textMuted, lineHeight: 17, marginBottom: 12 }}>
            Test soruları her girişte karışık sırayla gelir (aynı teste tekrar girildiğinde sıra bir
            öncekiyle aynı olmaz).
          </Text>
        </AdminCard>

        {/* Kurtarma: buluttaki içerik silindiyse cihazdaki kopyadan geri yükle */}
        <AdminSectionTitle
          label="Kurtarma"
          hint="Buluttaki konu/soru silindiyse, içeriği eklediğin cihazdaki kopyadan geri yükle"
        />
        <AdminCard>
          <Text style={[styles.dataHint, { color: colors.textSecondary, marginTop: 0 }]} testID="recovery-summary">
            {formatRecoverySummary(recoveryPlan, id => COURSES[id]?.title ?? id)}
          </Text>
          <View style={styles.dataRow}>
            <AdminButton
              small
              tone="neutral"
              icon="save-outline"
              label="Yedeği dosyaya indir"
              onPress={downloadBackup}
              flex
            />
            <AdminButton
              small
              tone="success"
              icon="cloud-upload-outline"
              label={
                recoverBusy
                  ? `Yükleniyor… ${recoverBusy.done}/${recoverBusy.total}`
                  : 'Cihazdaki kopyayı buluta yükle'
              }
              disabled={!!recoverBusy || (!recoveryPlan.topicCount && !recoveryPlan.tips.length)}
              onPress={() => setConfirm('recover')}
              flex
            />
          </View>
          {recoverResult ? (
            <Text style={[styles.dataHint, { color: colors.textSecondary }]} testID="recovery-result">
              {recoverResult}
            </Text>
          ) : null}
          <Text style={[styles.dataHint, { color: colors.textMuted }]}>
            Önce “Yedeği dosyaya indir” ile kopyayı sakla. Kurtarma bitene kadar “Yerel düzenlemeleri sil” ve
            “Tüm yönetim verisini sıfırla” düğmelerine basma, tarayıcı verilerini temizleme — kopya silinir.
          </Text>
        </AdminCard>

        {/* Data */}
        <AdminSectionTitle label="Veri" hint="Yedeğini al, başka cihaza taşı" />
        <AdminCard>
          <View style={styles.dataRow}>
            <AdminButton
              small
              tone="neutral"
              icon="download-outline"
              label="JSON dışa aktar"
              onPress={() => setDataSheet('export')}
              flex
            />
            <AdminButton
              small
              tone="neutral"
              icon="document-attach-outline"
              label="JSON içe aktar"
              onPress={() => {
                setImportDraft('');
                setImportMsg(null);
                setDataSheet('import');
              }}
              flex
            />
          </View>
          <View style={styles.dataRow}>
            <AdminButton
              small
              tone="ghost"
              icon="refresh-outline"
              label="Canlı içeriği yenile"
              onPress={() => app.refreshAllCourses()}
              flex
            />
            <AdminButton
              small
              tone="danger"
              icon="trash-outline"
              label="Yerel düzenlemeleri sil"
              onPress={() => setConfirm('content')}
              flex
            />
          </View>
          <Text style={[styles.dataHint, { color: colors.textMuted }]}>
            Son kayıt: {admin.state.savedAt ? new Date(admin.state.savedAt).toLocaleString('tr-TR') : '—'}
          </Text>
        </AdminCard>

        <AdminSectionTitle label="Tehlikeli bölge" />
        <AdminCard>
          <AdminButton
            label="Tüm yönetim verisini sıfırla"
            tone="danger"
            icon="alert-circle-outline"
            onPress={() => setConfirm('all')}
            style={{ alignSelf: 'stretch' }}
          />
          <Text style={[styles.dataHint, { color: colors.textMuted }]}>
            İçerik override’ları, kullanıcı kayıtları, ayarlar ve işlem geçmişi silinir.
          </Text>
        </AdminCard>
      </AdminGate>

      {/* Export / import */}
      <AdminSheet
        visible={dataSheet === 'export'}
        title="Yedek (JSON)"
        onClose={() => setDataSheet(null)}
        footer={<AdminButton label="Kapat" tone="neutral" onPress={() => setDataSheet(null)} flex />}
      >
        <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 8, lineHeight: 17 }}>
          Hepsini seç-kopyala: içeriği düzenleyip “JSON içe aktar” ile geri yükleyebilirsin.
        </Text>
        <ScrollView style={styles.codeBox} keyboardShouldPersistTaps="handled">
          <Text selectable style={[styles.code, { color: colors.textSecondary }]}>
            {admin.exportJson().slice(0, 20000)}
          </Text>
        </ScrollView>
      </AdminSheet>

      <AdminSheet
        visible={dataSheet === 'import'}
        title="Yedekten yükle"
        onClose={() => setDataSheet(null)}
        footer={
          <>
            <AdminButton label="Vazgeç" tone="neutral" onPress={() => setDataSheet(null)} flex />
            <AdminButton
              label="Yükle"
              tone="danger"
              icon="upload-outline"
              disabled={!importDraft.trim()}
              onPress={() => {
                const res = admin.importJson(importDraft);
                if (res.ok) {
                  setDataSheet(null);
                  app.refreshAllCourses();
                } else {
                  setImportMsg(res.error || 'Dosya okunamadı.');
                }
              }}
              flex
            />
          </>
        }
      >
        <AdminField
          label="JSON içeriği"
          value={importDraft}
          onChangeText={setImportDraft}
          multiline
          placeholder='{"content": … }'
          hint={importMsg || 'Tüm alanları geçerli bir AdminState JSON’u olacak şekilde yapıştır.'}
        />
      </AdminSheet>

      <AdminConfirm
        visible={confirm === 'recover'}
        title="Cihazdaki kopya buluta yüklensin mi?"
        confirmLabel="Buluta yükle"
        message={`${formatRecoverySummary(recoveryPlan, id => COURSES[id]?.title ?? id)}\n\nAynı adlı konular buluttaysa bu cihazdaki soru listesiyle değiştirilir. Diğer konulara dokunulmaz.`}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          setConfirm(null);
          setRecoverResult(null);
          setRecoverBusy({ done: 0, total: recoveryPlan.topicCount + (recoveryPlan.tips.length ? 1 : 0) });
          try {
            const res = await admin.restoreLocalContentToCloud((done, total) => setRecoverBusy({ done, total }));
            setRecoverResult(
              `${res.topics} konu, ${res.questions} soru${res.tips ? `, ${res.tips} hap bilgi` : ''} buluta yüklendi.` +
                (res.failed.length ? `\nYazılamayan ${res.failed.length}: ${res.failed.slice(0, 5).join(' · ')}` : '')
            );
          } catch (e) {
            setRecoverResult(`Kurtarma durdu: ${(e as Error).message}`);
          } finally {
            setRecoverBusy(null);
          }
        }}
      />

      <AdminConfirm
        visible={confirm === 'content'}
        title="Yerel düzenlemeleri sil"
        confirmLabel="Sil"
        message="Konu, soru ve hap bilgi override’ları silinir; canlı içerik geri gelir. Kullanıcılar ve ayarlar korunur."
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          setConfirm(null);
          Object.keys(admin.state.content.topics).forEach(id =>
            admin.restoreCourseTopics(id as any)
          );
          await admin.restoreTips();
          await app.refreshAllCourses();
        }}
      />

      <AdminConfirm
        visible={confirm === 'all'}
        title="Tüm yönetim verisini sıfırla"
        confirmLabel="Kalıcı olarak sil"
        message="Bu işlem geri alınamaz: içerik düzenlemeleri, kullanıcı listesi, ayarlar ve işlem geçmişi silinir."
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          setConfirm(null);
          await admin.resetAllContent();
        }}
      />
    </AdminScaffold>
  );
};

const styles = StyleSheet.create({
  dataRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  dataHint: { fontSize: 11, lineHeight: 16, marginTop: 4 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  codeBox: { maxHeight: 260, marginBottom: 6 },
  code: {
    fontFamily: 'monospace',
    fontSize: 10.5,
    lineHeight: 15,
  },
});
