import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useAppTheme, COURSES } from '../lib/theme';
import { useNavigation } from '@react-navigation/native';
import { useAdmin } from '../lib/AdminContext';
import { useMembership } from '../lib/MembershipContext';
import { CourseId, Question } from '../lib/types';
import { ALL_COURSE_IDS } from '../lib/adminStore';
import { formatQuestionLayout } from '../lib/textUtils';
import {
  QuestionMatch,
  QuestionPool,
  QuestionReport,
  ReportQuestionGroup,
  canonicalQuestionId,
  deleteReport,
  findReportedQuestion,
  formatReportDate,
  groupReports,
  listReports,
  reasonLabel,
  resolveQuestionReports,
  setReportStatus,
} from '../lib/questionReports';
import {
  AdminButton,
  AdminCard,
  AdminChip,
  AdminConfirm,
  AdminEmpty,
  AdminField,
  AdminIconButton,
  AdminScaffold,
  AdminSectionTitle,
  AdminSegmented,
  AdminSheet,
  AdminSpinner,
} from '../components/admin/ui';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const OPTIONS_LIMIT = 5;

type Filter = 'open' | 'resolved' | 'all';

interface Draft {
  question: string;
  options: string[];
  answer: number;
  explanation: string;
}

const toDraft = (q: Question): Draft => ({
  question: q.question,
  options: q.options.length >= 2 ? [...q.options] : [...q.options, ''],
  answer: q.answer,
  explanation: q.explanation || '',
});

export const AdminReportsScreen: React.FC = () => {
  const { colors } = useAppTheme();
  const admin = useAdmin();
  const navigation = useNavigation<any>();
  const { member } = useMembership();
  const adminLabel = member?.email || member?.displayName || 'admin';

  const [reports, setReports] = useState<QuestionReport[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('open');

  /** Açık detay: hangi soru grubu; soru içerik yüklemesi ve düzenleme durumu. */
  const [openKey, setOpenKey] = useState<string | null>(null);
  /** Bulunan soru (konu konumu ile). undefined = yükleniyor, null = bulunamadı. */
  const [match, setMatch] = useState<QuestionMatch | null | undefined>(undefined);
  const live: Question | null | undefined = match === undefined ? undefined : match?.question ?? null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<QuestionReport | 'all' | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setReports(await listReports());
    } catch (e: any) {
      setLoadError(e?.message || 'Bildirimler yüklenemedi');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const visible = useMemo(
    () => (reports || []).filter(r => filter === 'all' || r.status === filter),
    [reports, filter]
  );
  const groups = useMemo(() => groupReports(visible, [...admin.courseOrder, ...ALL_COURSE_IDS]), [visible, admin.courseOrder]);
  const openTotal = useMemo(() => (reports || []).filter(r => r.status === 'open').length, [reports]);

  /** Detay açıkken: tüm bildirimler (filtreden bağımsız) aynı soru için. */
  const detail: ReportQuestionGroup | null = useMemo(() => {
    if (!openKey) return null;
    const all = groupReports((reports || []).filter(r => keyOf(r) === openKey));
    return all[0]?.topics[0]?.questions[0] ?? null;
  }, [openKey, reports]);

  const courseName = (id: string) =>
    admin.courseTitle(id as CourseId, COURSES[id as CourseId]?.title || id);

  /**
   * Bildirilen soruyu bulur: önce bildirilen konu, sonra dersin diğer konuları
   * (taşınmış olabilir). Kimlik eşleşmesi önekten bağımsızdır; son çare metin.
   */
  const locate = useCallback(
    async (g: Pick<ReportQuestionGroup, 'courseId' | 'topicDocId' | 'questionId' | 'questionText'>) => {
      const courseId = g.courseId as CourseId;
      const topics = admin.topicsFor(courseId);
      const load = async (docId: string, name?: string): Promise<QuestionPool> => ({
        courseId,
        docId,
        topicName: name,
        questions: await admin.loadQuestions(courseId, docId).catch(() => [] as Question[]),
      });
      const home = g.topicDocId
        ? [await load(g.topicDocId, topics.find(t => t.docId === g.topicDocId)?.name || undefined)]
        : [];
      const first = findReportedQuestion(home, g);
      if (first) return first;
      const rest = await Promise.all(
        topics.filter(t => t.docId !== g.topicDocId).map(t => load(t.docId, t.name))
      );
      return findReportedQuestion([...home, ...rest], g);
    },
    [admin]
  );

  const openDetail = async (g: ReportQuestionGroup) => {
    const key = `${g.courseId}::${g.topicDocId}::${g.questionId}`;
    setOpenKey(key);
    setEditing(false);
    setDraft(null);
    setNotice(null);
    setMatch(undefined);
    try {
      setMatch(await locate(g));
    } catch {
      setMatch(null);
    }
  };

  const closeDetail = () => {
    setOpenKey(null);
    setEditing(false);
    setDraft(null);
    setNotice(null);
  };

  const startEdit = () => {
    if (!live) return;
    setDraft(toDraft(live));
    setEditing(true);
    setNotice(null);
  };

  const draftValid =
    !!draft && !!draft.question.trim() && draft.options.filter(o => o.trim()).length >= 2;

  const saveEdit = async () => {
    if (!detail || !match || !draft || !draftValid || busy) return;
    setBusy(true);
    try {
      const courseId = match.courseId as CourseId;
      const docId = match.docId;
      const list = await admin.materializeQuestions(courseId, docId);
      // Düzenlenecek soru, yöneticinin GERÇEK listesindeki kimliğiyle güncellenir
      // (bildirimdeki kimlik eski önekli biçimde olabilir).
      const target =
        list.find(q => String(q.id) === String(match.question.id)) ??
        list.find(q => canonicalQuestionId(q.id) === canonicalQuestionId(match.question.id));
      if (!target) throw new Error('Soru konunun güncel listesinde bulunamadı; listeyi yenileyip tekrar dene.');
      // Boş şıkları at; doğru cevabın indeksini kalanlara göre yeniden hesapla.
      const kept = draft.options.map((o, i) => ({ o: o.trim(), i })).filter(x => x.o);
      const options = kept.map(x => x.o);
      const pos = kept.findIndex(x => x.i === draft.answer);
      const answer = pos >= 0 ? pos : 0;
      const patch = {
        question: draft.question.trim(),
        options,
        answer,
        explanation: draft.explanation.trim(),
      };
      admin.updateQuestion(courseId, docId, String(target.id), patch);
      setMatch(m => (m ? { ...m, question: { ...m.question, ...target, ...patch } } : m));
      setEditing(false);
      setDraft(null);
      setNotice({ tone: 'success', text: 'Soru kaydedildi. Bildirimleri “çözüldü” olarak işaretleyebilirsin.' });
    } catch (e: any) {
      setNotice({ tone: 'danger', text: e?.message || 'Kaydedilemedi' });
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (fn: () => Promise<unknown>, ok: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      await refresh();
      setNotice({ tone: 'success', text: ok });
    } catch (e: any) {
      setNotice({ tone: 'danger', text: e?.message || 'İşlem başarısız' });
    } finally {
      setBusy(false);
    }
  };

  const resolveAll = () =>
    detail &&
    runAction(() => resolveQuestionReports(detail.questionId, adminLabel), 'Bildirimler çözüldü olarak işaretlendi.');

  const toggleReport = (r: QuestionReport) =>
    runAction(
      () => setReportStatus(r.id, r.status === 'open' ? 'resolved' : 'open', adminLabel),
      r.status === 'open' ? 'Bildirim çözüldü.' : 'Bildirim yeniden açıldı.'
    );

  const doDelete = async () => {
    const target = confirmDelete;
    setConfirmDelete(null);
    if (!target || !detail) return;
    if (target === 'all') {
      await runAction(async () => {
        for (const r of detail.reports) await deleteReport(r.id);
      }, 'Bildirimler silindi.');
      closeDetail();
    } else {
      await runAction(() => deleteReport(target.id), 'Bildirim silindi.');
    }
  };

  const topicExists = (courseId: string, docId: string) =>
    admin.topicsFor(courseId as CourseId).some(t => t.docId === docId);

  const noticeView = notice ? (
    <View
      style={[
        styles.notice,
        { width: '100%', marginBottom: 0, backgroundColor: notice.tone === 'success' ? colors.successSoft : colors.dangerSoft },
      ]}
    >
      <Ionicons
        name={notice.tone === 'success' ? 'checkmark-circle' : 'alert-circle'}
        size={15}
        color={notice.tone === 'success' ? colors.success : colors.danger}
      />
      <Text
        style={{
          flex: 1,
          fontSize: 12.5,
          fontWeight: '700',
          color: notice.tone === 'success' ? colors.success : colors.danger,
        }}
      >
        {notice.text}
      </Text>
    </View>
  ) : null;

  return (
    <AdminScaffold
      title="Hatalı Sorular"
      subtitle={
        reports ? `${openTotal} açık bildirim • ${reports.length} toplam` : 'Kullanıcı bildirimleri'
      }
      icon="warning-outline"
      right={
        <AdminIconButton icon="refresh" onPress={refresh} disabled={loading} color={colors.textSecondary} />
      }
    >
      <AdminSegmented
        value={filter}
        onChange={id => setFilter(id as Filter)}
        options={[
          { id: 'open', label: 'Açık' },
          { id: 'resolved', label: 'Çözülen' },
          { id: 'all', label: 'Tümü' },
        ]}
      />

      {loading && !reports && <AdminSpinner label="Bildirimler yükleniyor…" />}

      {loadError && (
        <AdminCard>
          <Text style={{ color: colors.danger, fontWeight: '800', fontSize: 13 }}>{loadError}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 17 }}>
            Supabase’de 0011_question_reports.sql geçişinin çalıştırıldığından emin ol.
          </Text>
          <AdminButton small label="Tekrar dene" icon="refresh" onPress={refresh} style={{ marginTop: 10 }} />
        </AdminCard>
      )}

      {reports && !loadError && groups.length === 0 && (
        <AdminEmpty
          icon="checkmark-done-outline"
          title={filter === 'open' ? 'Açık bildirim yok' : 'Bildirim yok'}
          hint="Kullanıcılar test ekranındaki ⚠ düğmesiyle hatalı soruları bildirir; burada ders ve konuya göre listelenir."
        />
      )}

      {groups.map(course => (
        <View key={course.courseId} style={{ marginBottom: 6 }}>
          <AdminSectionTitle
            label={courseName(course.courseId)}
            hint={`${course.total} bildirim${course.openCount ? ` • ${course.openCount} açık` : ''}`}
          />
          {course.topics.map(topic => (
            <AdminCard key={`${course.courseId}-${topic.topicDocId}`} pad={12}>
              <View style={styles.topicHead}>
                <Ionicons name="folder-open-outline" size={15} color={colors.primary} />
                <Text style={[styles.topicName, { color: colors.text }]} numberOfLines={1}>
                  {topic.topicName}
                </Text>
                {topic.openCount > 0 && <AdminChip compact tone="warning" label={`${topic.openCount} açık`} />}
              </View>

              {topic.questions.map((q, qi) => (
                <Pressable
                  key={q.questionId}
                  onPress={() => openDetail(q)}
                  testID={`report-q-${q.questionId}`}
                  style={({ pressed }) => [
                    styles.qRow,
                    {
                      borderTopColor: colors.border,
                      borderTopWidth: qi === 0 ? 0 : 1,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                    <Text style={[styles.qText, { color: colors.text }]} numberOfLines={2}>
                      {q.questionText || `Soru ${q.questionId}`}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                  </View>
                  {q.reports.slice(0, 3).map(r => (
                    <View key={r.id} style={styles.reporterLine}>
                      <Ionicons
                        name={r.status === 'open' ? 'alert-circle' : 'checkmark-circle'}
                        size={13}
                        color={r.status === 'open' ? colors.warning : colors.success}
                      />
                      <Text style={[styles.reporterText, { color: colors.textSecondary }]} numberOfLines={1}>
                        <Text style={{ fontWeight: '800', color: colors.text }}>
                          {r.reporterName || r.reporterEmail || 'Kullanıcı'}
                        </Text>
                        {' • '}
                        {formatReportDate(r.createdAt)}
                        {' • '}
                        {reasonLabel(r.reason)}
                      </Text>
                    </View>
                  ))}
                  {q.reports.length > 3 && (
                    <Text style={[styles.more, { color: colors.textMuted }]}>
                      +{q.reports.length - 3} bildirim daha
                    </Text>
                  )}
                </Pressable>
              ))}
            </AdminCard>
          ))}
        </View>
      ))}

      {/* Soru detayı + düzenleme */}
      <AdminSheet
        visible={!!openKey}
        title={editing ? 'Soruyu düzenle' : 'Bildirilen soru'}
        onClose={closeDetail}
        footer={
          editing ? (
            <>
              {noticeView}
              <AdminButton
                label="Vazgeç"
                tone="neutral"
                flex
                onPress={() => {
                  setEditing(false);
                  setDraft(null);
                }}
              />
              <AdminButton
                label={busy ? 'Kaydediliyor…' : 'Kaydet'}
                icon="checkmark"
                flex
                onPress={saveEdit}
                disabled={!draftValid || busy}
              />
            </>
          ) : (
            <>
              {noticeView}
              <AdminButton
                label="Bildirimleri sil"
                tone="danger"
                icon="trash-outline"
                flex
                disabled={busy || !detail?.reports.length}
                onPress={() => setConfirmDelete('all')}
              />
              {detail?.openCount ? (
                <AdminButton
                  label={busy ? 'İşleniyor…' : `Çözüldü işaretle (${detail.openCount})`}
                  tone="success"
                  icon="checkmark-done"
                  flex
                  disabled={busy}
                  onPress={resolveAll}
                />
              ) : (
                <AdminButton label="Kapat" tone="neutral" icon="checkmark" flex onPress={closeDetail} />
              )}
            </>
          )
        }
      >
        {detail && (
          <>
            {/* Üstte: konum + Düzenle */}
            <View style={styles.detailTop}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.crumb, { color: colors.textMuted }]} numberOfLines={1}>
                  {courseName(detail.courseId)} › {detail.topicName || detail.topicDocId || 'Konusuz'}
                </Text>
                <Text style={[styles.crumbId, { color: colors.textMuted }]} numberOfLines={1}>
                  Soru kimliği: {detail.questionId}
                </Text>
              </View>
              {!editing && (
                <AdminButton
                  small
                  label="Düzenle"
                  icon="create-outline"
                  onPress={startEdit}
                  disabled={!live}
                />
              )}
            </View>

            {editing && draft ? (
              <>
                <AdminField
                  label="Soru metni"
                  value={draft.question}
                  onChangeText={t => setDraft(d => (d ? { ...d, question: t } : d))}
                  multiline
                />
                <Text style={[styles.optionsLabel, { color: colors.textSecondary }]}>
                  Şıklar — doğru cevabı daireye dokunarak işaretle
                </Text>
                {draft.options.map((opt, i) => (
                  <View key={i} style={styles.optionRow}>
                    <Pressable
                      onPress={() => setDraft(d => (d ? { ...d, answer: i } : d))}
                      style={[
                        styles.letter,
                        {
                          backgroundColor: draft.answer === i ? colors.success : colors.surfaceSecondary,
                          borderColor: draft.answer === i ? colors.success : colors.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={draft.answer === i ? 'checkmark' : 'ellipse-outline'}
                        size={15}
                        color={draft.answer === i ? '#FFFFFF' : colors.textMuted}
                      />
                    </Pressable>
                    <View style={{ flex: 1 }}>
                      <AdminField
                        value={opt}
                        onChangeText={t =>
                          setDraft(d =>
                            d ? { ...d, options: d.options.map((o, idx) => (idx === i ? t : o)) } : d
                          )
                        }
                        placeholder={`${LETTERS[i]}) şık metni`}
                      />
                    </View>
                    <AdminIconButton
                      icon="remove-circle-outline"
                      size={18}
                      color={colors.danger}
                      disabled={draft.options.length <= 2}
                      onPress={() =>
                        setDraft(d => {
                          if (!d) return d;
                          const options = d.options.filter((_, idx) => idx !== i);
                          return { ...d, options, answer: Math.min(d.answer, options.length - 1) };
                        })
                      }
                    />
                  </View>
                ))}
                <AdminButton
                  small
                  tone="ghost"
                  label="Şık ekle"
                  icon="add"
                  disabled={draft.options.length >= OPTIONS_LIMIT}
                  onPress={() => setDraft(d => (d ? { ...d, options: [...d.options, ''] } : d))}
                  style={{ marginBottom: 14 }}
                />
                <AdminField
                  label="Açıklama / çözüm"
                  value={draft.explanation}
                  onChangeText={t => setDraft(d => (d ? { ...d, explanation: t } : d))}
                  multiline
                />
              </>
            ) : (
              <>
                {live === undefined && <AdminSpinner label="Soru yükleniyor…" />}
                {live === null && (
                  <AdminCard pad={12}>
                    <Text style={{ color: colors.warning, fontWeight: '800', fontSize: 12.5 }}>
                      {detail.topicDocId && !topicExists(detail.courseId, detail.topicDocId)
                        ? 'Bildirilen konu artık yok ve soru dersin diğer konularında da bulunamadı.'
                        : 'Soru bu derste bulunamadı (silinmiş ya da metni ve kimliği değişmiş olabilir).'}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 6, lineHeight: 18 }}>
                      Bildirim anındaki metin: {detail.questionText || '—'}
                    </Text>
                    {!!detail.topicDocId && topicExists(detail.courseId, detail.topicDocId) && (
                      <AdminButton
                        small
                        tone="ghost"
                        icon="open-outline"
                        label="Soru Havuzunda aç"
                        style={{ marginTop: 10, alignSelf: 'flex-start' }}
                        onPress={() => {
                          closeDetail();
                          navigation.navigate('AdminQuestions', {
                            courseId: detail.courseId,
                            topicDocId: detail.topicDocId,
                          });
                        }}
                      />
                    )}
                  </AdminCard>
                )}
                {match && match.how === 'moved' && (
                  <Text style={{ color: colors.textSecondary, fontSize: 11.5, marginBottom: 8 }}>
                    Soru başka konuya taşınmış: {match.topicName || match.docId}
                  </Text>
                )}
                {match && match.how === 'text' && (
                  <Text style={{ color: colors.textSecondary, fontSize: 11.5, marginBottom: 8 }}>
                    Soru metniyle eşleştirildi ({match.topicName || match.docId}).
                  </Text>
                )}
                {live && (
                  <AdminCard pad={12}>
                    <Text style={[styles.liveQ, { color: colors.text }]}>
                      {formatQuestionLayout(live.question)}
                    </Text>
                    {live.options.map((o, i) => {
                      const correct = i === live.answer;
                      return (
                        <View
                          key={i}
                          style={[
                            styles.liveOpt,
                            {
                              backgroundColor: correct ? colors.successSoft : colors.surfaceSecondary,
                              borderColor: correct ? colors.success : 'transparent',
                            },
                          ]}
                        >
                          <Text style={{ fontWeight: '800', color: correct ? colors.success : colors.textSecondary }}>
                            {LETTERS[i]})
                          </Text>
                          <Text style={{ flex: 1, color: colors.text, fontSize: 13, lineHeight: 18 }}>{o}</Text>
                          {correct && <Ionicons name="checkmark-circle" size={16} color={colors.success} />}
                        </View>
                      );
                    })}
                    {!!live.explanation && (
                      <Text style={[styles.liveExp, { color: colors.textSecondary }]}>
                        <Text style={{ fontWeight: '800' }}>Açıklama: </Text>
                        {live.explanation}
                      </Text>
                    )}
                  </AdminCard>
                )}

                <Text style={[styles.optionsLabel, { color: colors.textSecondary, marginTop: 4 }]}>
                  Bildirimler ({detail.reports.length})
                </Text>
                {detail.reports.map(r => (
                  <View
                    key={r.id}
                    style={[styles.reportItem, { borderColor: colors.border, backgroundColor: colors.surface }]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }} numberOfLines={1}>
                          {r.reporterName || 'İsimsiz kullanıcı'}
                        </Text>
                        <Text style={{ fontSize: 11.5, color: colors.textMuted }} numberOfLines={1}>
                          {r.reporterEmail || '—'} • {formatReportDate(r.createdAt)}
                        </Text>
                      </View>
                      <AdminChip
                        compact
                        tone={r.status === 'open' ? 'warning' : 'success'}
                        label={r.status === 'open' ? 'Açık' : 'Çözüldü'}
                      />
                    </View>
                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.text, marginTop: 6 }}>
                      {reasonLabel(r.reason)}
                    </Text>
                    {!!r.message && (
                      <Text style={{ fontSize: 12.5, color: colors.textSecondary, marginTop: 3, lineHeight: 18 }}>
                        “{r.message}”
                      </Text>
                    )}
                    {r.status === 'resolved' && r.resolvedAt && (
                      <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 4 }}>
                        Çözüldü: {formatReportDate(r.resolvedAt)}
                        {r.resolvedBy ? ` • ${r.resolvedBy}` : ''}
                      </Text>
                    )}
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                      <AdminButton
                        small
                        tone={r.status === 'open' ? 'success' : 'neutral'}
                        icon={r.status === 'open' ? 'checkmark' : 'refresh'}
                        label={r.status === 'open' ? 'Çözüldü' : 'Yeniden aç'}
                        disabled={busy}
                        onPress={() => toggleReport(r)}
                      />
                      <AdminButton
                        small
                        tone="ghost"
                        icon="trash-outline"
                        label="Sil"
                        disabled={busy}
                        onPress={() => setConfirmDelete(r)}
                      />
                    </View>
                  </View>
                ))}
              </>
            )}
          </>
        )}
      </AdminSheet>

      <AdminConfirm
        visible={!!confirmDelete}
        title={confirmDelete === 'all' ? 'Tüm bildirimler silinsin mi?' : 'Bildirim silinsin mi?'}
        message={
          confirmDelete === 'all'
            ? 'Bu soruya ait bütün bildirimler kalıcı olarak silinir. Soru etkilenmez.'
            : 'Bu bildirim kalıcı olarak silinir. Soru etkilenmez.'
        }
        onConfirm={doDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </AdminScaffold>
  );
};

function keyOf(r: QuestionReport) {
  return `${r.courseId}::${r.topicDocId}::${r.questionId}`;
}

const styles = StyleSheet.create({
  topicHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 4,
  },
  topicName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '800',
  },
  qRow: {
    paddingVertical: 10,
    gap: 4,
  },
  qText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  reporterLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reporterText: {
    flex: 1,
    fontSize: 11.5,
  },
  more: {
    fontSize: 11,
    fontWeight: '700',
  },
  detailTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  crumb: {
    fontSize: 12,
    fontWeight: '800',
  },
  crumbId: {
    fontSize: 10.5,
    marginTop: 2,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
  },
  liveQ: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 21,
    marginBottom: 10,
  },
  liveOpt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    marginBottom: 6,
  },
  liveExp: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 6,
  },
  optionsLabel: {
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  letter: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  reportItem: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
  },
});
