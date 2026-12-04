import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useAppTheme } from '../lib/theme';
import { useAdmin } from '../lib/AdminContext';
import { getTipsOverride } from '../lib/adminStore';
import { parseTipCard, splitTipBlocks } from '../lib/tipCard';
import {
  GENERAL_DECK,
  TIP_MAX_LENGTH,
  encodeTip,
  maxTipTextLength,
  tipDeckOf,
  tipText,
} from '../lib/tipCourse';
import { useTipCourses } from '../lib/useTipCourses';
import {
  AdminButton,
  AdminCard,
  AdminChip,
  AdminConfirm,
  AdminEmpty,
  AdminField,
  AdminIconButton,
  AdminRow,
  AdminScaffold,
  AdminSearchBar,
  AdminSectionTitle,
  AdminSheet,
} from '../components/admin/ui';
import { AdminGate } from '../components/admin/AdminGate';

/** Hap bilgi yazım taslağı (formlarda örnek olarak gösterilir). */
const TIP_TEMPLATE =
  "Kaşgarlı Mahmut (Divan-ı Lügati't-Türk) Türk adını nasıl karşılamıştır?\nCevap: Olgunluk çağı";

export const AdminTipsScreen: React.FC = () => {
  const { colors } = useAppTheme();
  const admin = useAdmin();
  const tips = admin.tips;
  const overridden = getTipsOverride() !== null;

  const { courses, knownIds, titleOf } = useTipCourses();

  const [search, setSearch] = useState('');
  /** 'all' | ders id | GENERAL_DECK (ders seçilmemiş) */
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [sheet, setSheet] = useState<{ mode: 'add' | 'edit'; index: number } | null>(null);
  const [draft, setDraft] = useState('');
  const [draftCourse, setDraftCourse] = useState<string | null>(null);
  const preview = useMemo(() => parseTipCard(draft), [draft]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkCourse, setBulkCourse] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ type: 'delete' | 'restore'; index: number } | null>(
    null
  );

  // Her madde gerçek (liste) indeksiyle; süzgeç ve arama bu listeyi daraltır.
  const indexed = useMemo(
    () => tips.map((raw, index) => ({ raw, index, deck: tipDeckOf(raw, knownIds), text: tipText(raw) })),
    [tips, knownIds]
  );
  const deckCount = (key: string) => indexed.filter(t => t.deck === key).length;
  const generalCount = deckCount(GENERAL_DECK);

  const q = search.trim().toLocaleLowerCase('tr-TR');
  const filtered = indexed.filter(
    t =>
      (courseFilter === 'all' || t.deck === courseFilter) &&
      (!q || t.text.toLocaleLowerCase('tr-TR').includes(q))
  );

  /** Yeni maddenin varsayılan dersi: seçili ders, yoksa ilk ders. */
  const defaultCourse = () =>
    courseFilter !== 'all' && courseFilter !== GENERAL_DECK ? courseFilter : courses[0]?.id ?? null;

  const draftLimit = maxTipTextLength(draftCourse);
  const draftTooLong = encodeTip(draftCourse, draft).length > TIP_MAX_LENGTH;

  // Toplu ekleme: her kart soru satırı + “Cevap:” satırı; kart “Cevap:” satırında biter.
  const bulk = useMemo(() => splitTipBlocks(bulkText), [bulkText]);
  const bulkLines = bulk.items;
  const bulkTooLong = bulkLines.filter(l => encodeTip(bulkCourse, l).length > TIP_MAX_LENGTH);
  const bulkPlain = bulkLines.filter(l => !parseTipCard(l)).length;

  const coursePicker = (value: string | null, onChange: (id: string) => void, testID: string) => (
    <View style={styles.pickerRow} testID={testID}>
      {courses.map(c => (
        <AdminChip
          key={c.id}
          label={c.hidden ? `${c.title} (gizli)` : c.title}
          active={value === c.id}
          onPress={() => onChange(c.id)}
        />
      ))}
    </View>
  );

  return (
    <AdminScaffold
      title="Hap Bilgiler"
      subtitle={`${tips.length} madde • her dersin kartları ayrı destede`}
      icon="bulb-outline"
      right={
        <AdminChip
          label={admin.cloudWrite?.error ? 'Bulut hatası' : admin.cloudWrite?.busy ? 'Buluta yazılıyor' : overridden ? 'Yerel taslak' : 'Canlı'}
          tone={admin.cloudWrite?.error ? 'danger' : overridden || admin.cloudWrite?.busy ? 'warning' : 'success'}
          icon={overridden ? 'phone-portrait-outline' : 'cloud-outline'}
          compact
        />
      }
    >
      <AdminGate>
        {admin.cloudWrite?.error ? (
          <AdminRow
            icon="cloud-offline-outline"
            title="Buluta yazma başarısız"
            subtitle={`${admin.cloudWrite.error} — taslak korunuyor; otomatik olarak yeniden denenecek.`}
            right={null}
          />
        ) : null}
        <AdminSearchBar value={search} onChangeText={setSearch} placeholder="Hap bilgide ara" />

        {/* Ders süzgeci: her dersin kartları ayrı yönetilir */}
        <View style={styles.pickerRow} testID="admin-tip-course-filter">
          <AdminChip
            label={`Tümü (${tips.length})`}
            active={courseFilter === 'all'}
            onPress={() => setCourseFilter('all')}
          />
          {courses.map(c => (
            <AdminChip
              key={c.id}
              label={`${c.title}${c.hidden ? ' (gizli)' : ''} (${deckCount(c.id)})`}
              active={courseFilter === c.id}
              onPress={() => setCourseFilter(c.id)}
            />
          ))}
          {generalCount > 0 && (
            <AdminChip
              label={`Ders seçilmemiş (${generalCount})`}
              tone="warning"
              active={courseFilter === GENERAL_DECK}
              onPress={() => setCourseFilter(GENERAL_DECK)}
            />
          )}
        </View>

        {generalCount > 0 && courseFilter !== GENERAL_DECK && (
          <AdminRow
            icon="alert-circle-outline"
            iconColor={colors.warning}
            title={`${generalCount} maddenin dersi seçilmemiş`}
            subtitle="Kullanıcılar bunları “Genel” destesinde görür. Bir derse taşımak için dokun."
            onPress={() => setCourseFilter(GENERAL_DECK)}
          />
        )}

        <View style={styles.topRow}>
          <AdminButton
            small
            label="Yeni hap bilgi"
            icon="add"
            onPress={() => {
              setDraft('');
              setDraftCourse(defaultCourse());
              setSheet({ mode: 'add', index: -1 });
            }}
          />
          <AdminButton
            small
            tone="neutral"
            label="Başa ekle"
            icon="arrow-up-circle-outline"
            onPress={() => {
              setDraft('');
              setDraftCourse(defaultCourse());
              setSheet({ mode: 'add', index: 0 });
            }}
          />
          <AdminButton
            small
            tone="neutral"
            label="Toplu ekle"
            icon="documents-outline"
            onPress={() => {
              setBulkText('');
              setBulkCourse(defaultCourse());
              setBulkOpen(true);
            }}
          />
          {courseFilter === GENERAL_DECK && generalCount > 0 && (
            <AdminButton
              small
              tone="success"
              label="Hepsini bir derse taşı"
              icon="swap-horizontal-outline"
              onPress={() => setMoveOpen(true)}
            />
          )}
        </View>

        {filtered.length === 0 ? (
          <AdminCard>
            <AdminEmpty
              icon="bulb-outline"
              title={tips.length === 0 ? 'Liste boş' : search.trim() ? 'Sonuç yok' : 'Bu derste hap bilgi yok'}
              hint={
                tips.length === 0
                  ? 'İlk hap bilgiyi ekle — ana ekrandaki kartta ve Hap Bilgi sekmesinde görünür.'
                  : search.trim()
                  ? 'Aramayı temizle.'
                  : '“Yeni hap bilgi” ya da “Toplu ekle” ile bu derse kart ekle.'
              }
            />
          </AdminCard>
        ) : (
          <>
            <AdminSectionTitle
              label={`${filtered.length} madde${courseFilter === 'all' ? '' : ` • ${courseFilter === GENERAL_DECK ? 'Ders seçilmemiş' : titleOf(courseFilter)}`}`}
              hint="Oklar maddenin bu listedeki sırasını değiştirir; kullanıcılar her dersin kartlarını bu sırayla görür."
            />
            <AdminCard pad={4}>
              {filtered.map((tip, i) => {
                const { index, raw, deck, text } = tip;
                const card = parseTipCard(raw);
                const courseName = deck === GENERAL_DECK ? 'Ders seçilmemiş' : titleOf(deck);
                const openEdit = () => {
                  setDraft(text);
                  setDraftCourse(deck === GENERAL_DECK ? null : deck);
                  setSheet({ mode: 'edit', index });
                };
                return (
                  <AdminRow
                    key={`${index}_${raw.slice(0, 24)}`}
                    compact
                    icon="flash-outline"
                    iconColor={deck === GENERAL_DECK ? colors.warning : undefined}
                    title={`${i + 1}. ${card ? card.question : text}`}
                    subtitle={
                      [card ? `Cevap: ${card.answer.replace(/\s*\n\s*/g, ' ')}` : '', courseFilter === 'all' ? courseName : '']
                        .filter(Boolean)
                        .join(' • ') || undefined
                    }
                    onPress={openEdit}
                    right={
                      <View style={styles.rowActions}>
                        <AdminIconButton
                          icon="chevron-up"
                          size={15}
                          disabled={i <= 0}
                          onPress={() => admin.swapTips(index, filtered[i - 1].index)}
                        />
                        <AdminIconButton
                          icon="chevron-down"
                          size={15}
                          disabled={i >= filtered.length - 1}
                          onPress={() => admin.swapTips(index, filtered[i + 1].index)}
                        />
                        <AdminIconButton
                          icon="create-outline"
                          size={15}
                          onPress={openEdit}
                        />
                        <AdminIconButton
                          icon="trash-outline"
                          size={15}
                          color={colors.danger}
                          onPress={() => setConfirm({ type: 'delete', index })}
                        />
                      </View>
                    }
                  />
                );
              })}
            </AdminCard>
          </>
        )}

        {overridden && (
          <View style={styles.resetRow}>
            <AdminButton
              label="Listeyi buluttan geri yükle"
              tone="danger"
              icon="cloud-download-outline"
              onPress={() => setConfirm({ type: 'restore', index: -1 })}
              style={{ alignSelf: 'stretch' }}
            />
            <Text style={[styles.resetHint, { color: colors.textMuted }]}>
              Yerel liste silinir, kpssasistani.com üzerindeki canlı liste geri gelir.
            </Text>
          </View>
        )}
      </AdminGate>

      <AdminSheet
        visible={!!sheet}
        title={sheet?.mode === 'add' ? 'Yeni hap bilgi' : 'Hap bilgiyi düzenle'}
        onClose={() => setSheet(null)}
        footer={
          <>
            <AdminButton label="Vazgeç" tone="neutral" onPress={() => setSheet(null)} flex />
            <AdminButton
              label="Kaydet"
              icon="checkmark"
              disabled={!tipText(draft) || !draftCourse || draftTooLong}
              onPress={() => {
                const encoded = encodeTip(draftCourse, draft);
                if (sheet?.mode === 'add') admin.addTip(encoded, sheet.index === 0 ? 0 : undefined);
                else if (sheet) admin.updateTip(sheet.index, encoded);
                setSheet(null);
              }}
              flex
            />
          </>
        }
      >
        <AdminSectionTitle
          label="Ders"
          hint={draftCourse ? undefined : 'Kartın görüneceği dersi seç.'}
        />
        {coursePicker(draftCourse, setDraftCourse, 'admin-tip-course-picker')}
        <AdminField
          label="Metin"
          value={draft}
          onChangeText={setDraft}
          multiline
          placeholder={TIP_TEMPLATE}
          hint={`Biçim: ilk satıra soru, alt satıra “Cevap: …”. Soru ön yüzde, cevap arka yüzde görünür. En fazla ${draftLimit} karakter.`}
        />
        {draft.trim().length > 0 && (
          <View
            testID="tip-preview"
            style={{
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surfaceSecondary,
              borderRadius: 12,
              padding: 10,
              marginBottom: 10,
              gap: 4,
            }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: '900', letterSpacing: 0.6, color: colors.textMuted }}>
              KARTTA BÖYLE GÖRÜNÜR
            </Text>
            {preview ? (
              <>
                <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                  Ön yüz: {preview.question}
                </Text>
                <Text style={{ fontSize: 12.5, color: colors.textSecondary, lineHeight: 18 }}>
                  Arka yüz: {preview.answer}
                </Text>
              </>
            ) : (
              <Text style={{ fontSize: 12, color: colors.warning, lineHeight: 17 }}>
                “Cevap:” satırı yok — kart dönmez, düz bilgi olarak gösterilir. Soru kartı için
                sorunun altına “Cevap: …” yaz.
              </Text>
            )}
            {draftTooLong && (
              <Text style={{ fontSize: 12, color: colors.danger, fontWeight: '700' }}>
                {tipText(draft).length}/{draftLimit} — bulut bu uzunluktaki maddeyi kabul etmez.
              </Text>
            )}
          </View>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 4 }}>
          <Ionicons name="information-circle" size={14} color={colors.textMuted} />
          <Text style={{ fontSize: 11.5, color: colors.textMuted, flex: 1, lineHeight: 16 }}>
            Öğrencilerin “öğrendim / kaydettim” işaretleri metne bağlıdır; metni değiştirmek
            işaretleri sıfırlar, dersi değiştirmek sıfırlamaz.
          </Text>
        </View>
      </AdminSheet>

      <AdminSheet
        visible={bulkOpen}
        title="Toplu hap bilgi ekle"
        onClose={() => setBulkOpen(false)}
        footer={
          <>
            <AdminButton label="Vazgeç" tone="neutral" onPress={() => setBulkOpen(false)} flex />
            <AdminButton
              label={bulkLines.length ? `${bulkLines.length} madde ekle` : 'Ekle'}
              icon="checkmark"
              disabled={!bulkCourse || bulkLines.length === 0 || bulkTooLong.length > 0}
              onPress={() => {
                admin.addTips(bulkLines.map(l => encodeTip(bulkCourse, l)));
                setBulkOpen(false);
                if (bulkCourse) setCourseFilter(bulkCourse);
              }}
              flex
            />
          </>
        }
      >
        <AdminSectionTitle label="Ders" />
        {coursePicker(bulkCourse, setBulkCourse, 'admin-tip-bulk-course')}
        <AdminField
          label="Kartlar (soru + “Cevap:” satırı)"
          value={bulkText}
          onChangeText={setBulkText}
          multiline
          placeholder={`${TIP_TEMPLATE}\n\nTBMM hangi tarihte açılmıştır?\nCevap: 23 Nisan 1920`}
          hint={`Her kart: soru satırı, altında “Cevap: …” satırı. Kart “Cevap:” satırında biter; kartlar arasına boş satır koymak isteğe bağlı. Kart başına en fazla ${maxTipTextLength(bulkCourse)} karakter.`}
        />
        <Text
          testID="admin-tip-bulk-summary"
          style={{ fontSize: 12, fontWeight: '700', color: bulkTooLong.length ? colors.danger : colors.textSecondary, marginBottom: 6 }}
        >
          {bulkTooLong.length
            ? `${bulkTooLong.length} kart çok uzun — kısaltmadan eklenemez.`
            : `${bulkLines.length} kart${bulkCourse ? ` • ${titleOf(bulkCourse)}` : ''}`}
        </Text>
        {(bulkPlain > 0 || bulk.orphans.length > 0) && (
          <Text
            testID="admin-tip-bulk-warning"
            style={{ fontSize: 12, color: colors.warning, lineHeight: 17, marginBottom: 6 }}
          >
            {[
              bulkPlain > 0 ? `${bulkPlain} maddede “Cevap:” yok — düz bilgi olarak eklenir.` : '',
              bulk.orphans.length > 0
                ? `${bulk.orphans.length} “Cevap:” satırının üstünde soru yok — atlanır.`
                : '',
            ]
              .filter(Boolean)
              .join(' ')}
          </Text>
        )}
      </AdminSheet>

      <AdminSheet
        visible={moveOpen}
        title="Dersi seçilmemiş maddeleri taşı"
        onClose={() => setMoveOpen(false)}
        footer={<AdminButton label="Vazgeç" tone="neutral" onPress={() => setMoveOpen(false)} flex />}
      >
        <Text style={{ fontSize: 12.5, color: colors.textSecondary, lineHeight: 18, marginBottom: 10 }}>
          {generalCount} madde seçtiğin derse taşınır. Öğrencilerin işaretleri korunur. Tek tek
          taşımak için maddeye dokunup dersini değiştirebilirsin.
        </Text>
        {coursePicker(
          null,
          id => {
            admin.setTipsCourse(
              indexed.filter(t => t.deck === GENERAL_DECK).map(t => t.index),
              id
            );
            setMoveOpen(false);
            setCourseFilter(id);
          },
          'admin-tip-move-course'
        )}
      </AdminSheet>

      <AdminConfirm
        visible={confirm?.type === 'delete'}
        title="Hap bilgiyi sil"
        message="Madde listeden kaldırılacak."
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) admin.deleteTip(confirm.index);
          setConfirm(null);
        }}
      />

      <AdminConfirm
        visible={confirm?.type === 'restore'}
        title="Buluttan geri yükle"
        confirmLabel="Sıfırla"
        message="Yaptığın tüm hap bilgi düzenlemeleri silinecek."
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          setConfirm(null);
          await admin.restoreTips();
        }}
      />
    </AdminScaffold>
  );
};

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  pickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 0 },
  resetRow: { marginTop: 16, gap: 6 },
  resetHint: { fontSize: 11.5, lineHeight: 16, textAlign: 'center' },
});
