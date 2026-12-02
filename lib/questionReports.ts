import * as auth from './authClient';
import { restFetch } from './sbGateway';
import type { CourseId, Question } from './types';

/** Hatalı soru bildirimi — Supabase `question_reports` tablosu (0011). */
export type ReportReason = 'answer' | 'question' | 'options' | 'explanation' | 'other';

export const REPORT_REASONS: { id: ReportReason; label: string; icon: string }[] = [
  { id: 'answer', label: 'Cevap anahtarı yanlış', icon: 'key-outline' },
  { id: 'question', label: 'Soru metninde hata', icon: 'document-text-outline' },
  { id: 'options', label: 'Şıklarda hata', icon: 'list-outline' },
  { id: 'explanation', label: 'Açıklama hatalı', icon: 'bulb-outline' },
  { id: 'other', label: 'Diğer', icon: 'ellipsis-horizontal-circle-outline' },
];

export function reasonLabel(reason: string): string {
  return REPORT_REASONS.find(r => r.id === reason)?.label || 'Diğer';
}

export interface QuestionReport {
  id: string;
  questionId: string;
  courseId: CourseId | string;
  topicDocId: string;
  topicName: string;
  questionText: string;
  reason: ReportReason;
  message: string;
  reporterUserId: string;
  reporterEmail: string;
  reporterName: string;
  status: 'open' | 'resolved';
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

export type ReportResult =
  | { ok: true }
  | { ok: false; error: 'auth' | 'rate_limited' | 'network' | 'unknown'; message: string };

const MAX_MESSAGE = 500;

/** Kullanıcı tarafı: soruyu hatalı olarak bildirir (kimlik oturumdan alınır). */
export async function reportQuestion(
  q: Question,
  reason: ReportReason,
  message: string
): Promise<ReportResult> {
  try {
    const token = await auth.currentAccessToken();
    if (!token) {
      return { ok: false, error: 'auth', message: 'Bildirim göndermek için giriş yapmalısın.' };
    }
    const res = await restFetch('rpc/kpss_report_question', '', {
      method: 'POST',
      body: JSON.stringify({
        p_question_id: String(q.id),
        p_course_id: String(q.courseId || ''),
        p_topic_doc_id: String(q.topicDocId || ''),
        p_topic_name: String(q.topicName || '').slice(0, 200),
        p_question_text: String(q.question || '').slice(0, 2000),
        p_reason: reason,
        p_message: message.trim().slice(0, MAX_MESSAGE),
      }),
    });
    if (res.ok) return { ok: true };
    const raw = res.raw || '';
    if (/rate_limited/i.test(raw)) {
      return {
        ok: false,
        error: 'rate_limited',
        message: 'Çok fazla bildirim gönderdin. Lütfen daha sonra tekrar dene.',
      };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, error: 'auth', message: 'Oturumun geçersiz. Lütfen yeniden giriş yap.' };
    }
    if (res.status === 0) {
      return { ok: false, error: 'network', message: 'Sunucuya ulaşılamadı.' };
    }
    return { ok: false, error: 'unknown', message: `Bildirim gönderilemedi (${res.status}).` };
  } catch {
    return { ok: false, error: 'network', message: 'Bağlantı hatası. İnternetini kontrol et.' };
  }
}

/* ---------------------------------------------------------------- yönetici */

export async function listReports(): Promise<QuestionReport[]> {
  const res = await restFetch('question_reports', 'select=*&order=createdAt.desc&limit=1000', {
    method: 'GET',
  });
  if (!res.ok) throw new Error(`Bildirimler yüklenemedi (${res.status})`);
  const body = await res.json();
  return Array.isArray(body) ? (body as QuestionReport[]) : [];
}

export async function setReportStatus(
  id: string,
  status: 'open' | 'resolved',
  by: string
): Promise<void> {
  const patch =
    status === 'resolved'
      ? { status, resolvedAt: new Date().toISOString(), resolvedBy: by }
      : { status, resolvedAt: null, resolvedBy: null };
  const res = await restFetch('question_reports', `id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`Güncellenemedi (${res.status})`);
}

/** Bir sorunun tüm açık bildirimlerini çözüldü olarak işaretler. */
export async function resolveQuestionReports(questionId: string, by: string): Promise<void> {
  const res = await restFetch(
    'question_reports',
    `questionId=eq.${encodeURIComponent(questionId)}&status=eq.open`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'resolved', resolvedAt: new Date().toISOString(), resolvedBy: by }),
    }
  );
  if (!res.ok) throw new Error(`Güncellenemedi (${res.status})`);
}

export async function deleteReport(id: string): Promise<void> {
  const res = await restFetch('question_reports', `id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  });
  if (!res.ok) throw new Error(`Silinemedi (${res.status})`);
}

/* ------------------------------------------------------------ gruplama */

export interface ReportQuestionGroup {
  questionId: string;
  courseId: string;
  topicDocId: string;
  topicName: string;
  questionText: string;
  reports: QuestionReport[];
  openCount: number;
  lastAt: string;
}
export interface ReportTopicGroup {
  topicDocId: string;
  topicName: string;
  questions: ReportQuestionGroup[];
  openCount: number;
}
export interface ReportCourseGroup {
  courseId: string;
  topics: ReportTopicGroup[];
  openCount: number;
  total: number;
}

/** Ders → konu → soru kırılımı; her seviyede en yeni bildirim üstte. */
export function groupReports(reports: QuestionReport[], courseOrder: string[] = []): ReportCourseGroup[] {
  const courses = new Map<string, Map<string, Map<string, ReportQuestionGroup>>>();
  for (const r of reports) {
    const c = courses.get(r.courseId) ?? new Map();
    courses.set(r.courseId, c);
    const topicKey = r.topicDocId || '';
    const t = c.get(topicKey) ?? new Map();
    c.set(topicKey, t);
    const g: ReportQuestionGroup = t.get(r.questionId) ?? {
      questionId: r.questionId,
      courseId: r.courseId,
      topicDocId: r.topicDocId,
      topicName: r.topicName,
      questionText: r.questionText,
      reports: [],
      openCount: 0,
      lastAt: r.createdAt,
    };
    g.reports.push(r);
    if (r.status === 'open') g.openCount++;
    if (r.createdAt > g.lastAt) g.lastAt = r.createdAt;
    if (!g.topicName && r.topicName) g.topicName = r.topicName;
    t.set(r.questionId, g);
  }
  const byLast = (a: { lastAt: string }, b: { lastAt: string }) => (a.lastAt < b.lastAt ? 1 : -1);
  const out: ReportCourseGroup[] = [];
  for (const [courseId, topics] of courses) {
    const topicGroups: ReportTopicGroup[] = [];
    for (const [topicDocId, qs] of topics) {
      const questions = [...qs.values()]
        .map(q => ({ ...q, reports: [...q.reports].sort(byCreated) }))
        .sort((a, b) => b.openCount - a.openCount || byLast(a, b));
      topicGroups.push({
        topicDocId,
        topicName: questions.find(q => q.topicName)?.topicName || topicDocId || 'Konusuz',
        questions,
        openCount: questions.reduce((n, q) => n + q.openCount, 0),
      });
    }
    topicGroups.sort((a, b) => b.openCount - a.openCount || a.topicName.localeCompare(b.topicName, 'tr'));
    out.push({
      courseId,
      topics: topicGroups,
      openCount: topicGroups.reduce((n, t) => n + t.openCount, 0),
      total: topicGroups.reduce((n, t) => n + t.questions.reduce((m, q) => m + q.reports.length, 0), 0),
    });
  }
  const rank = (id: string) => {
    const i = courseOrder.indexOf(id);
    return i < 0 ? 999 : i;
  };
  out.sort((a, b) => rank(a.courseId) - rank(b.courseId) || a.courseId.localeCompare(b.courseId));
  return out;
}

function byCreated(a: QuestionReport, b: QuestionReport) {
  return a.createdAt < b.createdAt ? 1 : -1;
}

export function formatReportDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('tr-TR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
