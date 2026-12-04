/**
 * Kurtarma: yönetim panelinin bu cihazda tuttuğu içerik kopyasından (konu ve
 * soru listeleri, `@kpss_admin_v1`) buluta geri yükleme planı.
 *
 * Panel bir konuya soru eklerken/düzenlerken konunun TÜM soru listesini cihazda
 * da saklar ve bu kopya buluta yazıldıktan sonra silinmez. Buluttaki içerik
 * silinirse (ör. wipe_content.sql), içeriği ekleyen cihazda bu kopya durur.
 *
 * Bu dosya saf TS'dir (React Native import'u yok) — node'da test edilir.
 */
import type { CourseId, Question, TopicMeta } from './types';

export interface RecoveryContent {
  topics?: Partial<Record<string, TopicMeta[]>> | null;
  questions?: Record<string, Question[] | null | undefined> | null;
  tips?: string[] | null;
}

export interface RecoveryTopic {
  topic: TopicMeta;
  order: number;
  /** null: cihazda bu konunun soru listesi yok (yalnız konu başlığı yazılır). */
  questions: Question[] | null;
}

export interface RecoveryCourse {
  courseId: CourseId;
  topics: RecoveryTopic[];
  questionCount: number;
}

export interface RecoveryPlan {
  courses: RecoveryCourse[];
  topicCount: number;
  questionCount: number;
  tips: string[];
}

/**
 * Cihazdaki kopyadan geri yükleme planı. Ders sırası `courseIds` ile verilir.
 * - Konu listesindeki her konu, varsa soru listesiyle birlikte.
 * - Konu listesinde olmayan ama soru listesi duran konular da eklenir
 *   (ad, soruların `topicName` alanından).
 * - Boş dersler atlanır.
 */
export function buildRecoveryPlan(content: RecoveryContent | null | undefined, courseIds: readonly CourseId[]): RecoveryPlan {
  const topicsByCourse = content?.topics || {};
  const questions = content?.questions || {};
  const courses: RecoveryCourse[] = [];
  let topicCount = 0;
  let questionCount = 0;

  for (const courseId of courseIds) {
    const listed = Array.isArray(topicsByCourse[courseId]) ? (topicsByCourse[courseId] as TopicMeta[]) : [];
    const seen = new Set<string>();
    const topics: RecoveryTopic[] = [];
    const push = (meta: TopicMeta) => {
      if (!meta || !meta.docId || seen.has(meta.docId)) return;
      seen.add(meta.docId);
      const list = questions[`${courseId}:${meta.docId}`];
      const qs = Array.isArray(list) ? list : null;
      topics.push({
        topic: { ...meta, id: meta.id || meta.docId, questionCount: qs ? qs.length : meta.questionCount || 0 },
        order: topics.length,
        questions: qs,
      });
    };
    listed.forEach(push);
    // Konu listesinde olmayan soru listeleri (konu başka cihazda eklenmiş olabilir).
    const prefix = `${courseId}:`;
    for (const key of Object.keys(questions)) {
      if (!key.startsWith(prefix)) continue;
      const docId = key.slice(prefix.length);
      const list = questions[key];
      if (!docId || seen.has(docId) || !Array.isArray(list) || list.length === 0) continue;
      const name = String(list.find(q => q?.topicName)?.topicName || docId);
      push({ docId, id: docId, name, questionCount: list.length });
    }
    if (!topics.length) continue;
    const count = topics.reduce((n, t) => n + (t.questions?.length || 0), 0);
    courses.push({ courseId, topics, questionCount: count });
    topicCount += topics.length;
    questionCount += count;
  }

  const tips = Array.isArray(content?.tips) ? content!.tips!.filter(t => typeof t === 'string' && t.trim()) : [];
  return { courses, topicCount, questionCount, tips };
}

/** Panelde tek satırlık özet. */
export function formatRecoverySummary(plan: RecoveryPlan, titleOf: (id: CourseId) => string = id => id): string {
  if (!plan.topicCount && !plan.tips.length) return 'Bu cihazda geri yüklenecek içerik kopyası yok.';
  const parts = plan.courses.map(c => `${titleOf(c.courseId)}: ${c.topics.length} konu, ${c.questionCount} soru`);
  if (plan.tips.length) parts.push(`${plan.tips.length} hap bilgi`);
  return parts.join(' • ');
}
