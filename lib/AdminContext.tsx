import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppState } from 'react-native';
import { CourseId, Question, TopicMeta } from './types';
import {
  AdminActivity,
  AdminRole,
  AdminSettings,
  AdminUser,
  UserStatus,
  VipPlan,
  clearQuestionsOverride,
  clearTipsOverride,
  bumpLocalUsage,
  clearTopicsOverride,
  countOverrides,
  ensureQuestionsOverride,
  ensureTopicsOverride,
  getAdminState,
  getQuestionsOverride,
  getTopicsOverride,
  hydrateAdminState,
  questionKey,
  resetAdminState,
  subscribeAdmin,
  syncMembersIntoAdmin,
  updateAdminSettings,
  updateAdminState,
  writeAdminState,
  writeQuestionsOverride,
  writeTipsOverride,
  writeTopicsOverride,
  ALL_COURSE_IDS,
  type AdminState,
} from './adminStore';
import { fetchTopicQuestions, clearKpssCaches } from './kpssApi';
import { COURSES } from './theme';
import { shuffleArray } from './textUtils';
import {
  getCloudWriteStatus,
  readMembershipPolicy,
  retryFailedWrites,
  subscribeCloudWrite,
  writeCourseDoc,
  writeMembershipPolicy,
  writeTipsDoc,
  writeTopicDoc,
  writeTopicMeta,
  deleteTopicDoc,
  type CloudWriteStatus,
} from './cloudWrite';
import { useApp } from './AppContext';
import { encodeTip } from './tipCourse';
import { buildRecoveryPlan, type RecoveryPlan } from './localRecovery';

export type VipGateKey = keyof AdminSettings['vipGates'];
export type FeatureKey = keyof AdminSettings['featureFlags'];

interface AdminContextValue {
  state: AdminState;
  settings: AdminSettings;
  users: AdminUser[];
  activity: AdminActivity[];
  overrides: ReturnType<typeof countOverrides>;

  /* access control derived from the local profile */
  localUser: AdminUser;
  isVip: boolean;
  isVipGated: (gate: VipGateKey) => boolean;
  featureOn: (feature: FeatureKey) => boolean;
  maintenanceActive: boolean;
  announcement: AdminSettings['announcement'];
  examDateOverride: string | null;
  courseOrder: CourseId[];
  hiddenCourses: CourseId[];
  courseTitle: (courseId: CourseId, fallback: string) => string;

  /* topics */
  topicsFor: (courseId: CourseId) => TopicMeta[];
  addTopic: (courseId: CourseId, name: string) => void;
  renameTopic: (courseId: CourseId, docId: string, name: string) => void;
  deleteTopic: (courseId: CourseId, docId: string) => void;
  duplicateTopic: (courseId: CourseId, docId: string) => void;
  sendTopicTo: (courseId: CourseId, docId: string, where: 'top' | 'bottom') => void;
  moveTopic: (courseId: CourseId, index: number, dir: -1 | 1) => void;
  setTopicOrder: (courseId: CourseId, from: number, to: number) => void;
  restoreCourseTopics: (courseId: CourseId) => Promise<void>;

  /* questions */
  loadQuestions: (courseId: CourseId, docId: string) => Promise<Question[]>;
  materializeQuestions: (courseId: CourseId, docId: string) => Promise<Question[]>;
  createQuestion: (courseId: CourseId, docId: string, q: Question) => void;
  /** Tek işlemde birden çok soru: tek yazma + tek etkinlik kaydı (toplu ekleme). */
  createQuestions: (courseId: CourseId, docId: string, list: Question[]) => void;
  updateQuestion: (
    courseId: CourseId,
    docId: string,
    id: string,
    patch: Partial<Question>
  ) => void;
  deleteQuestion: (courseId: CourseId, docId: string, id: string) => void;
  /** Çoklu seçimden silme: N id = TEK yazma + TEK etkinlik kaydı. */
  deleteQuestions: (courseId: CourseId, docId: string, ids: string[]) => void;
  duplicateQuestion: (courseId: CourseId, docId: string, id: string) => void;
  moveQuestion: (courseId: CourseId, docId: string, index: number, dir: -1 | 1) => void;
  shuffleQuestions: (courseId: CourseId, docId: string) => void;
  moveQuestionToTopic: (
    courseId: CourseId,
    fromDocId: string,
    toDocId: string,
    id: string
  ) => Promise<void>;
  restoreTopicQuestions: (courseId: CourseId, docId: string) => Promise<void>;

  /* tips */
  tips: string[];
  addTip: (text: string, index?: number) => void;
  updateTip: (index: number, text: string) => void;
  deleteTip: (index: number) => void;
  moveTip: (index: number, dir: -1 | 1) => void;
  /** Toplu ekleme (sona). Boş satırlar atlanır. */
  addTips: (texts: string[]) => void;
  /** İki maddenin yerini değiştirir (ders içi sıralama). */
  swapTips: (a: number, b: number) => void;
  /** Verilen maddeleri bir derse taşır (null → ders seçilmemiş). */
  /** Maddeleri derse (ve isteğe bağlı konuya) taşır; konu verilmezse konusu kalkar. */
  setTipsCourse: (indices: number[], courseId: string | null, topicId?: string | null) => void;
  restoreTips: () => Promise<void>;

  /* users */
  upsertUser: (user: AdminUser) => void;
  deleteUser: (id: string) => void;
  patchUser: (id: string, patch: Partial<AdminUser>) => void;
  toggleVip: (id: string) => void;
  grantVip: (id: string, plan: VipPlan, days: number) => void;
  revokeVip: (id: string) => void;
  setUserRole: (id: string, role: AdminRole) => void;
  /** Mirrors the Supabase `memberships` collection into the panel user list. */
  syncCloudMembers: (
    members: {
      id: string;
      email: string;
      displayName: string;
      role: AdminRole;
      status: string;
      vip: boolean;
      vipPlan: VipPlan;
      vipExpiresAt: string;
      createdAt: string;
      lastLoginAt: string;
      city: string;
      exam: string;
      note: string;
      testsCompleted: number;
      questionsSolved: number;
      netSum: number;
    }[]
  ) => { cloud: number };
  syncCloudMemberPatch: (
    remoteId: string,
    patch: Partial<
      Pick<AdminUser, 'vip' | 'vipPlan' | 'status' | 'note' | 'role'> & { vipExpiresAt: string | null }
    >
  ) => void;
  dropCloudMember: (remoteId: string) => void;
  /** Mirror a finished test onto the local device profile (panel usage rows). */
  addLocalUsage: (
    courseId: string,
    stats: { total: number; correct: number; wrong: number }
  ) => void;
  setUserStatus: (id: string, status: UserStatus) => void;
  bulkVip: (ids: string[], enable: boolean, plan?: VipPlan, days?: number) => void;

  /* settings, catalog & data */
  patchSettings: (patch: Partial<AdminSettings>) => void;
  /** Panel düzenlemelerinin buluta yazım durumu (bekletme yok; hata burada görünür). */
  cloudWrite: CloudWriteStatus;
  /** Hatalı yazıları aynı işlerle yeniden dener. */
  retryCloudWrites: () => Promise<{ retried: number; ok: number }>;
  /** Kurtarma: bu cihazdaki içerik kopyasının planı (konular, sorular, hap bilgiler). */
  localRecoveryPlan: () => RecoveryPlan;
  /** Kurtarma: bu cihazdaki içerik kopyasını buluta yazar. */
  restoreLocalContentToCloud: (
    onProgress?: (done: number, total: number) => void
  ) => Promise<{ topics: number; questions: number; tips: number; failed: string[] }>;
  /** Üyelik politikası nereden okundu: bulut mu, yalnız bu cihaz mı. */
  policySource: 'unknown' | 'cloud' | 'device' | 'denied';
  /** `meta/membership_policy` belgesini yeniden okuyup uygular. */
  pullMembershipPolicy: () => Promise<boolean>;
  /** Mevcut politikayı buluta yaz (panel “buluta gönder” dokunuşu). */
  pushMembershipPolicy: () => void;
  setCourseOrder: (order: CourseId[]) => void;
  toggleCourseHidden: (courseId: CourseId) => void;
  renameCourse: (courseId: CourseId, title: string) => void;
  resetAllContent: () => Promise<void>;
  exportJson: () => string;
  importJson: (raw: string) => { ok: boolean; error?: string };
}

const AdminContext = createContext<AdminContextValue | null>(null);

export const AdminProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const state = useSyncExternalStore(subscribeAdmin, getAdminState, getAdminState);
  const cloudWrite = useSyncExternalStore(subscribeCloudWrite, getCloudWriteStatus, getCloudWriteStatus);
  const [policySource, setPolicySource] = useState<'unknown' | 'cloud' | 'device' | 'denied'>('unknown');
  const { catalog, dailyTips, refreshAllCourses, refreshTips, streak, results, favorites, mistakes } =
    useApp();
  // Loading the saved overrides bumps the store revision, which makes AppContext
  // re-resolve the catalog and tip list — no cache drop needed.
  useEffect(() => {
    hydrateAdminState();
  }, []);

  /** Logs one admin action. The kpss read caches keep the raw cloud lists and the
   *  admin overrides shadow them at read time, so they stay valid across edits. */
  const touch = useCallback((activity?: { icon: string; label: string }) => {
    if (activity) {
      updateAdminState(s => s, activity);
    }
  }, []);

  /* ------------------------------------------------------------ topics */

  const topicsFor = useCallback(
    (courseId: CourseId): TopicMeta[] =>
      getTopicsOverride(courseId) ?? catalog[courseId] ?? [],
    [catalog]
  );

  /** Keeps topic.questionCount in sync with the admin question overrides. */
  const syncCounts = useCallback(
    (courseId: CourseId, docId: string) => {
      const qs = getQuestionsOverride(courseId, docId);
      if (!qs) return;
      const topics = ensureTopicsOverride(courseId, topicsFor(courseId));
      let changed = false;
      const next = topics.map(t => {
        if (t.docId !== docId || t.questionCount === qs.length) return t;
        changed = true;
        return { ...t, questionCount: qs.length };
      });
      if (changed) writeTopicsOverride(courseId, next);
    },
    [topicsFor]
  );

  const addTopic = useCallback(
    (courseId: CourseId, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const topics = ensureTopicsOverride(courseId, topicsFor(courseId));
      const docId = `admin_${Date.now().toString(36)}`;
      writeTopicsOverride(courseId, [
        ...topics,
        { docId, id: docId, name: trimmed, questionCount: 0 },
      ]);
      writeQuestionsOverride(courseId, docId, []);
      touch({ icon: 'add-circle-outline', label: `${courseId}: “${trimmed}” konusu eklendi` });
      void writeTopicMeta(courseId, docId, { docId, id: docId, name: trimmed, questionCount: 0 }, topics.length);
    },
    [touch, topicsFor]
  );

  const renameTopic = useCallback(
    (courseId: CourseId, docId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const topics = ensureTopicsOverride(courseId, topicsFor(courseId)).map(t =>
        t.docId === docId ? { ...t, name: trimmed } : t
      );
      writeTopicsOverride(courseId, topics);
      touch({ icon: 'create-outline', label: `Konu adı “${trimmed}” olarak güncellendi` });
      void writeTopicMeta(
        courseId,
        docId,
        { docId, id: docId, name: trimmed, questionCount: getQuestionsOverride(courseId, docId)?.length ?? 0 },
        topics.findIndex(t => t.docId === docId)
      );
    },
    [touch, topicsFor]
  );

  const deleteTopic = useCallback(
    (courseId: CourseId, docId: string) => {
      const topics = ensureTopicsOverride(courseId, topicsFor(courseId)).filter(
        t => t.docId !== docId
      );
      writeTopicsOverride(courseId, topics);
      clearQuestionsOverride(courseId, docId);
      touch({ icon: 'trash-outline', label: `${courseId}: bir konu silindi` });
      void deleteTopicDoc(courseId, docId);
    },
    [touch, topicsFor]
  );

  /** Clones a topic together with its (materialized) question list. */
  const duplicateTopic = useCallback(
    (courseId: CourseId, docId: string) => {
      const topics = ensureTopicsOverride(courseId, topicsFor(courseId));
      const source = topics.find(t => t.docId === docId);
      if (!source) return;
      const newDocId = `admin_${Date.now().toString(36)}`;
      const idx = topics.findIndex(t => t.docId === docId);
      const clone: TopicMeta = {
        ...source,
        docId: newDocId,
        id: newDocId,
        name: `${source.name} (kopya)`,
      };
      const next = [...topics];
      next.splice(idx + 1, 0, clone);
      writeTopicsOverride(courseId, next);
      const questions = getQuestionsOverride(courseId, docId) ?? [];
      const stamp = Date.now().toString(36);
      const copyList = questions.map((q, i) => ({
        ...q,
        id: `dup_${stamp}_${i}`,
        topicDocId: newDocId,
        topicName: clone.name,
        options: [...q.options],
      }));
      writeQuestionsOverride(courseId, newDocId, copyList);
      touch({ icon: 'copy-outline', label: `“${source.name}” kopyalandı` });
      // ANINDA Supabase: kaynak sorular henüz indirilmediyse buluttan okunur,
      // sonra kopya konu + soruları olduğu gibi yazılır (cihazda kalmaz).
      void (async () => {
        const base = getQuestionsOverride(courseId, docId) ?? (await fetchTopicQuestions(courseId, docId, source.name));
        const list = (base || []).map((q, i) => ({
          ...q,
          id: `dup_${stamp}_${i}`,
          topicDocId: newDocId,
          topicName: clone.name,
          options: [...q.options],
        }));
        if (list.length) writeQuestionsOverride(courseId, newDocId, list);
        await writeTopicDoc(courseId, newDocId, { ...clone, questionCount: list.length }, list, idx + 1);
      })();
    },
    [touch, topicsFor]
  );

  const sendTopicTo = useCallback(
    (courseId: CourseId, docId: string, where: 'top' | 'bottom') => {
      const topics = ensureTopicsOverride(courseId, topicsFor(courseId));
      const idx = topics.findIndex(t => t.docId === docId);
      if (idx < 0) return;
      const next = [...topics];
      const [item] = next.splice(idx, 1);
      if (where === 'top') next.unshift(item);
      else next.push(item);
      writeTopicsOverride(courseId, next);
      touch();
      // ANINDA Supabase: yerini değiştiren HER konunun `order` değeri yazılır.
      const lo = Math.min(idx, where === 'top' ? 0 : next.length - 1);
      const hi = Math.max(idx, where === 'top' ? 0 : next.length - 1);
      for (let i = lo; i <= hi; i++) {
        const t = next[i];
        if (t && topics[i]?.docId !== t.docId) writeTopicMeta(courseId, t.docId, t, i);
      }
    },
    [touch, topicsFor]
  );

  const setTopicOrder = useCallback(
    (courseId: CourseId, from: number, to: number) => {
      const topics = ensureTopicsOverride(courseId, topicsFor(courseId));
      if (from < 0 || from >= topics.length) return;
      const target = Math.max(0, Math.min(topics.length - 1, to));
      const next = [...topics];
      const [moved] = next.splice(from, 1);
      next.splice(target, 0, moved);
      writeTopicsOverride(courseId, next);
      touch();
      // ANINDA Supabase: yer değiştiren konuların `order` alanı buluta yazılır;
      // aksi hâlde sıralama yalnız bu cihazda geçerli olurdu.
      const lo = Math.min(from, target);
      const hi = Math.max(from, target);
      for (let i = lo; i <= hi; i++) {
        const t = next[i];
        if (t && topics[i]?.docId !== t.docId) writeTopicMeta(courseId, t.docId, t, i);
      }
    },
    [touch, topicsFor]
  );

  const moveTopic = useCallback(
    (courseId: CourseId, index: number, dir: -1 | 1) => {
      setTopicOrder(courseId, index, index + dir);
    },
    [setTopicOrder]
  );

  const restoreCourseTopics = useCallback(
    async (courseId: CourseId) => {
      clearTopicsOverride(courseId);
      clearKpssCaches();
      touch({ icon: 'cloud-download-outline', label: `${courseId}: konu listesi buluta sıfırlandı` });
      await refreshAllCourses();
    },
    [refreshAllCourses, touch]
  );

  /* --------------------------------------------------------- questions */

  const loadQuestions = useCallback(
    async (courseId: CourseId, docId: string): Promise<Question[]> => {
      const override = getQuestionsOverride(courseId, docId);
      if (override) return override;
      const meta = topicsFor(courseId).find(t => t.docId === docId);
      return fetchTopicQuestions(courseId, docId, meta?.name);
    },
    [topicsFor]
  );

  const materializeQuestions = useCallback(
    async (courseId: CourseId, docId: string): Promise<Question[]> => {
      const live = await loadQuestions(courseId, docId);
      return ensureQuestionsOverride(courseId, docId, live);
    },
    [loadQuestions]
  );

  /**
   * Mutates the admin question list for a topic. The list must already be
   * materialized (screens do that right after loading) so live content is
   * never accidentally replaced by a partial write.
   */
  const editList = useCallback(
    (
      courseId: CourseId,
      docId: string,
      mutator: (list: Question[]) => Question[],
      activity?: { icon: string; label: string }
    ): void => {
      const current = getQuestionsOverride(courseId, docId);
      if (!current) return;
      const next = mutator(current);
      writeQuestionsOverride(courseId, docId, next);
      syncCounts(courseId, docId);
      touch(activity);
      // ANINDA Supabase: soru düzenlemesi cihazda bekletilmez, belge hemen yazılır.
      const topics = topicsFor(courseId);
      const index = topics.findIndex(t => t.docId === docId);
      void writeTopicDoc(
        courseId,
        docId,
        index >= 0 ? topics[index] : { docId, id: docId, name: docId, questionCount: next.length },
        next,
        index < 0 ? topics.length : index
      );
    },
    [syncCounts, touch, topicsFor]
  );

  /**
   * Bir konunun belgesini (sorularıyla birlikte) ANINDA buluta yazar.
   * Panelin tüm konu düzeyi eylemleri bu yardımcıdan geçer — hiçbir düzenleme
   * cihazda bekletilmez; belge ya yazılır ya da ekran hatayı gösterir.
   */
  const pushTopicDocFor = useCallback(
    (courseId: CourseId, docId: string, order?: number) => {
      const topics = topicsFor(courseId);
      const index = topics.findIndex(t => t.docId === docId);
      if (index < 0) return;
      const topic = topics[index];
      const list = getQuestionsOverride(courseId, docId) ?? [];
      void writeTopicDoc(courseId, docId, topic, list, order ?? index);
    },
    [topicsFor]
  );

  const createQuestion = useCallback(
    (courseId: CourseId, docId: string, q: Question) => {
      editList(courseId, docId, list => [...list, { ...q, courseId, topicDocId: docId }], {
        icon: 'help-outline',
        label: 'Yeni soru eklendi',
      });
    },
    [editList]
  );

  const createQuestions = useCallback(
    (courseId: CourseId, docId: string, list: Question[]) => {
      if (!list.length) return;
      editList(
        courseId,
        docId,
        cur => [...cur, ...list.map(q => ({ ...q, courseId, topicDocId: docId }))],
        {
          icon: 'albums-outline',
          label: `${list.length} soru toplu eklendi`,
        }
      );
    },
    [editList]
  );

  const updateQuestion = useCallback(
    (courseId: CourseId, docId: string, id: string, patch: Partial<Question>) => {
      editList(
        courseId,
        docId,
        list => list.map(q => (String(q.id) === String(id) ? { ...q, ...patch } : q)),
        { icon: 'create-outline', label: 'Soru güncellendi' }
      );
    },
    [editList]
  );

  const deleteQuestion = useCallback(
    (courseId: CourseId, docId: string, id: string) => {
      editList(courseId, docId, list => list.filter(q => String(q.id) !== String(id)), {
        icon: 'trash-outline',
        label: 'Soru silindi',
      });
    },
    [editList]
  );

  const deleteQuestions = useCallback(
    (courseId: CourseId, docId: string, ids: string[]) => {
      const drop = new Set((ids || []).map(String));
      if (!drop.size) return;
      editList(
        courseId,
        docId,
        list => list.filter(q => !drop.has(String(q.id))),
        { icon: 'trash-outline', label: `${drop.size} soru toplu silindi` }
      );
    },
    [editList]
  );

  const duplicateQuestion = useCallback(
    (courseId: CourseId, docId: string, id: string) => {
      editList(
        courseId,
        docId,
        list => {
          const idx = list.findIndex(q => String(q.id) === String(id));
          if (idx < 0) return list;
          const copy: Question = {
            ...list[idx],
            id: `${list[idx].id}_k_${Date.now().toString(36)}`,
            options: [...list[idx].options],
          };
          const next = [...list];
          next.splice(idx + 1, 0, copy);
          return next;
        },
        { icon: 'copy-outline', label: 'Soru kopyalandı' }
      );
    },
    [editList]
  );

  const moveQuestion = useCallback(
    (courseId: CourseId, docId: string, index: number, dir: -1 | 1) => {
      const target = index + dir;
      editList(courseId, docId, list => {
        if (index < 0 || index >= list.length || target < 0 || target >= list.length) {
          return list;
        }
        const next = [...list];
        const [item] = next.splice(index, 1);
        next.splice(target, 0, item);
        return next;
      });
    },
    [editList]
  );

  const shuffleQuestions = useCallback(
    (courseId: CourseId, docId: string) => {
      editList(courseId, docId, list => shuffleArray(list), {
        icon: 'shuffle',
        label: 'Soru sırası karıştırıldı',
      });
    },
    [editList]
  );

  const moveQuestionToTopic = useCallback(
    async (courseId: CourseId, fromDocId: string, toDocId: string, id: string) => {
      if (fromDocId === toDocId) return;
      const source = getQuestionsOverride(courseId, fromDocId);
      if (!source) return;
      const moving = source.find(q => String(q.id) === String(id));
      if (!moving) return;

      const topics = ensureTopicsOverride(courseId, topicsFor(courseId));
      const targetName = topics.find(t => t.docId === toDocId)?.name;
      const targetList = getQuestionsOverride(courseId, toDocId) ?? (await loadQuestions(courseId, toDocId));

      writeQuestionsOverride(courseId, fromDocId, source.filter(q => String(q.id) !== String(id)));
      writeQuestionsOverride(courseId, toDocId, [
        ...targetList,
        { ...moving, topicDocId: toDocId, topicName: targetName },
      ]);
      syncCounts(courseId, fromDocId);
      syncCounts(courseId, toDocId);
      touch({ icon: 'arrow-forward-outline', label: 'Soru başka konuya taşındı' });
      // ANINDA Supabase: TAŞIMA iki belgeyi birden değiştirir — ikisi de yazılır,
      // yoksa buluttaki liste soruyu hâlâ eski konuda gösterir.
      const fromIndex = topics.findIndex(t => t.docId === fromDocId);
      const toIndex = topics.findIndex(t => t.docId === toDocId);
      if (fromIndex >= 0)
        void writeTopicDoc(courseId, fromDocId, topics[fromIndex], source.filter(q => String(q.id) !== String(id)), fromIndex);
      if (toIndex >= 0)
        void writeTopicDoc(courseId, toDocId, topics[toIndex], [...targetList, { ...moving, topicDocId: toDocId, topicName: targetName }], toIndex);
    },
    [loadQuestions, syncCounts, touch, topicsFor]
  );

  const restoreTopicQuestions = useCallback(
    async (courseId: CourseId, docId: string) => {
      clearQuestionsOverride(courseId, docId);
      clearKpssCaches();
      touch({ icon: 'cloud-download-outline', label: 'Soru listesi buluttan geri yüklendi' });
      await refreshAllCourses();
    },
    [refreshAllCourses, touch]
  );

  /** Ders belgesini (başlık/ikon/sıra/gizli) anında buluta yazar. */
  const pushCourseDoc = useCallback((courseId: CourseId) => {
    const st = getAdminState();
    const cfg = (COURSES as Record<CourseId, { title: string; icon: string }>)[courseId];
    const order = (st.content.courseOrder || ALL_COURSE_IDS).indexOf(courseId);
    void writeCourseDoc(courseId, {
      title: st.content.courseTitles?.[courseId] || cfg?.title || courseId,
      icon: cfg?.icon || 'book-outline',
      order: order >= 0 ? order : 0,
      hidden: (st.content.hiddenCourses || []).includes(courseId),
    });
  }, []);

  /**
   * Toplu içerik değişimlerinden SONRA (yedekten dönüş, toplu yazım) her belgeyi
   * sırayla buluta gönderir. Soru listesi YALNIZ yerel taslak varsa yazılır;
   * taslağı olmayan konuda buluttaki liste korunur (writeTopicMeta önce okur) —
   * böylece "geri yükle" buluttaki soruları silmez.
   */
  const pushAllContentToCloud = useCallback(async () => {
    const st = getAdminState();
    for (const courseId of ALL_COURSE_IDS) {
      pushCourseDoc(courseId);
      const topics = topicsFor(courseId);
      for (let i = 0; i < topics.length; i++) {
        const t = topics[i];
        const draft = getQuestionsOverride(courseId, t.docId);
        if (draft) await writeTopicDoc(courseId, t.docId, t, draft, i);
        else await writeTopicMeta(courseId, t.docId, t, i);
      }
    }
    await writeTipsDoc(st.content.tips ?? []);
  }, [pushCourseDoc, topicsFor]);

  /**
   * Politika buluttan okunur ve yerel ayara UYGULANIR (updateAdminSettings buluta
   * geri yazmaz → döngü olmaz). Bulutta belge yoksa “yalnız bu cihaz” durumu panelde
   * tek satırda görünür; kimse yanlış kuralı geçerli sanmaz.
   */
  const pullMembershipPolicy = useCallback(async () => {
    const res = await readMembershipPolicy();
    if (res.ok && res.policy) {
      const p = res.policy;
      updateAdminSettings({
        membership: {
          enforce: p.enforce,
          freeTestsPerCourse: p.freeTestsPerCourse,
          cloudVip: true,
          cloudMembers: true,
          defaultTrialDays: p.defaultTrialDays,
          requireApproval: p.requireApproval,
        },
        registrationOpen: p.registrationOpen,
      });
      setPolicySource('cloud');
      return true;
    }
    setPolicySource(res.ok ? 'device' : 'denied');
    return false;
  }, []);

  useEffect(() => {
    void pullMembershipPolicy();
  }, [pullMembershipPolicy]);

  /* -------------------------------------------------------------- tips */

  const tips = state.content.tips ?? dailyTips;

  const mutateTips = useCallback(
    (mutator: (list: string[]) => string[], activity?: { icon: string; label: string }) => {
      const base = getAdminState().content.tips ?? dailyTips;
      const next = mutator(base);
      writeTipsOverride(next);
      touch(activity);
    },
    [dailyTips, touch]
  );

  const addTip = useCallback(
    (text: string, index?: number) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      mutateTips(list => {
        const next = [...list];
        next.splice(index === undefined ? next.length : index, 0, trimmed);
        return next;
      }, { icon: 'bulb-outline', label: 'Hap bilgi eklendi' });
    },
    [mutateTips]
  );

  const updateTip = useCallback(
    (index: number, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      mutateTips(list => list.map((t, i) => (i === index ? trimmed : t)), {
        icon: 'create-outline',
        label: 'Hap bilgi güncellendi',
      });
    },
    [mutateTips]
  );

  const deleteTip = useCallback(
    (index: number) => {
      mutateTips(list => list.filter((_, i) => i !== index), {
        icon: 'trash-outline',
        label: 'Hap bilgi silindi',
      });
    },
    [mutateTips]
  );

  const moveTip = useCallback(
    (index: number, dir: -1 | 1) => {
      const target = index + dir;
      mutateTips(list => {
        if (target < 0 || target >= list.length) return list;
        const next = [...list];
        const [item] = next.splice(index, 1);
        next.splice(target, 0, item);
        return next;
      });
    },
    [mutateTips]
  );

  const addTips = useCallback(
    (texts: string[]) => {
      const items = texts.map(t => t.trim()).filter(Boolean);
      if (!items.length) return;
      mutateTips(list => [...list, ...items], {
        icon: 'bulb-outline',
        label: `${items.length} hap bilgi eklendi`,
      });
    },
    [mutateTips]
  );

  const swapTips = useCallback(
    (a: number, b: number) => {
      mutateTips(list => {
        if (a === b || a < 0 || b < 0 || a >= list.length || b >= list.length) return list;
        const next = [...list];
        [next[a], next[b]] = [next[b], next[a]];
        return next;
      });
    },
    [mutateTips]
  );

  const setTipsCourse = useCallback(
    (indices: number[], courseId: string | null, topicId?: string | null) => {
      const set = new Set(indices);
      if (!set.size) return;
      mutateTips(list => list.map((t, i) => (set.has(i) ? encodeTip(courseId, t, topicId) || t : t)), {
        icon: 'swap-horizontal-outline',
        label: `${set.size} hap bilgi ${topicId ? 'konuya' : 'derse'} taşındı`,
      });
    },
    [mutateTips]
  );

  // The pending bit is persisted with the draft. Retry transient failures without
  // requiring a button, and never mark a newer edit as sent by an older request.
  useEffect(() => {
    const draft = state.content.tips;
    if (!state.content.tipsPending || !draft) return;
    let stopped = false;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = 1000;
    const attempt = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      if (timer) clearTimeout(timer);
      const res = await writeTipsDoc(draft);
      inFlight = false;
      if (stopped) return;
      if (res.ok) {
        await refreshTips();
        if (stopped) return;
        updateAdminState(s => {
          if (s.content.tips !== draft || !s.content.tipsPending) return s;
          return { ...s, content: { ...s.content, tips: null, tipsPending: false } };
        });
      } else {
        timer = setTimeout(() => void attempt(), delay);
        delay = Math.min(delay * 2, 16000);
      }
    };
    const app = AppState.addEventListener('change', status => { if (status === 'active') void attempt(); });
    const online = () => { void attempt(); };
    if (typeof window !== 'undefined') window.addEventListener('online', online);
    void attempt();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      app.remove();
      if (typeof window !== 'undefined') window.removeEventListener('online', online);
    };
  }, [state.content.tips, state.content.tipsPending, refreshTips]);

  const restoreTips = useCallback(async () => {
    clearTipsOverride();
    touch({ icon: 'cloud-download-outline', label: 'Hap bilgiler buluttan geri yüklendi' });
    await refreshAllCourses();
  }, [refreshAllCourses, touch]);

  /* ------------------------------------------------------------- users */

  const mutateUsers = useCallback(
    (
      mutator: (users: AdminUser[]) => AdminUser[],
      activity?: { icon: string; label: string }
    ) => {
      updateAdminState(s => ({ ...s, users: mutator(s.users) }), activity);
    },
    []
  );

  const upsertUser = useCallback(
    (user: AdminUser) => {
      mutateUsers(list => {
        const idx = list.findIndex(u => u.id === user.id);
        if (idx < 0) return [user, ...list];
        const next = [...list];
        next[idx] = { ...next[idx], ...user };
        return next;
      }, { icon: 'person-outline', label: `Kullanıcı kaydı: ${user.name}` });
    },
    [mutateUsers]
  );

  const deleteUser = useCallback(
    (id: string) => {
      mutateUsers(list => list.filter(u => u.id !== id), {
        icon: 'person-remove-outline',
        label: 'Kullanıcı silindi',
      });
    },
    [mutateUsers]
  );

  const patchUser = useCallback(
    (id: string, patch: Partial<AdminUser>) => {
      mutateUsers(list => list.map(u => (u.id === id ? { ...u, ...patch } : u)));
    },
    [mutateUsers]
  );

  const expiryFor = (plan: VipPlan, days: number): string | null => {
    if (plan === 'lifetime' || plan === 'free') return null;
    return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  };

  const grantVip = useCallback(
    (id: string, plan: VipPlan, days: number) => {
      mutateUsers(
        list =>
          list.map(u =>
            u.id === id
              ? { ...u, vip: plan !== 'free', vipPlan: plan, vipExpiresAt: expiryFor(plan, days) }
              : u
          ),
        { icon: 'diamond-outline', label: 'VIP verildi' }
      );
    },
    [mutateUsers]
  );

  const revokeVip = useCallback(
    (id: string) => {
      mutateUsers(
        list =>
          list.map(u =>
            u.id === id ? { ...u, vip: false, vipPlan: 'free', vipExpiresAt: null } : u
          ),
        { icon: 'diamond-outline', label: 'VIP kaldırıldı' }
      );
    },
    [mutateUsers]
  );

  const toggleVip = useCallback(
    (id: string) => {
      const user = getAdminState().users.find(u => u.id === id);
      if (!user) return;
      if (user.vip) revokeVip(id);
      else grantVip(id, 'monthly', 30);
    },
    [grantVip, revokeVip]
  );

  const setUserRole = useCallback(
    (id: string, role: AdminRole) => {
      mutateUsers(list => list.map(u => (u.id === id ? { ...u, role } : u)), {
        icon: 'shield-checkmark-outline',
        label: `Rol güncellendi: ${role}`,
      });
    },
    [mutateUsers]
  );

  const setUserStatus = useCallback(
    (id: string, status: UserStatus) => {
      mutateUsers(list => list.map(u => (u.id === id ? { ...u, status } : u)), {
        icon: status === 'active' ? 'checkmark-circle-outline' : 'ban-outline',
        label: `Hesap durumu: ${status}`,
      });
    },
    [mutateUsers]
  );

  const bulkVip = useCallback(
    (ids: string[], enable: boolean, plan: VipPlan = 'monthly', days = 30) => {
      const idSet = new Set(ids);
      mutateUsers(
        list =>
          list.map(u =>
            idSet.has(u.id)
              ? enable
                ? { ...u, vip: true, vipPlan: plan, vipExpiresAt: expiryFor(plan, days) }
                : { ...u, vip: false, vipPlan: 'free' as VipPlan, vipExpiresAt: null }
              : u
          ),
        { icon: 'people-outline', label: `${ids.length} kullanıcıda VIP ${enable ? 'açıldı' : 'kapatıldı'}` }
      );
    },
    [mutateUsers]
  );

  /** Mirrors the Supabase memberships collection into the panel user list. */
  const syncCloudMembers = useCallback<AdminContextValue['syncCloudMembers']>(
    members => {
      const res = syncMembersIntoAdmin(members as any);
      return { cloud: res.cloud };
    },
    []
  );

  const syncCloudMemberPatch = useCallback<AdminContextValue['syncCloudMemberPatch']>(
    (remoteId, patch) => {
      mutateUsers(list =>
        list.map(u => (u.remoteId === remoteId ? { ...u, ...(patch as Partial<AdminUser>) } : u))
      );
    },
    [mutateUsers]
  );

  const addLocalUsage = useCallback<AdminContextValue['addLocalUsage']>(
    (courseId, questionCount) => {
      mutateUsers(list => bumpLocalUsage(list, courseId, questionCount));
    },
    [mutateUsers]
  );

  const dropCloudMember = useCallback<AdminContextValue['dropCloudMember']>(
    remoteId => {
      mutateUsers(list => list.filter(u => u.remoteId !== remoteId));
    },
    [mutateUsers]
  );

  /* ------------------------------------------------------ settings etc */

  const retryCloudWrites = useCallback(() => retryFailedWrites(), []);

  const localRecoveryPlan = useCallback(
    () => buildRecoveryPlan(getAdminState().content, ALL_COURSE_IDS),
    []
  );

  /**
   * Kurtarma: buluttaki içerik silindiğinde, içeriği ekleyen cihazda kalan konu
   * ve soru listelerini buluta geri yazar. Her konu sırayla yazılır; sonuç
   * (başarısız olanlar dahil) döner. Hap bilgiler yalnız cihazda kopya varsa yazılır.
   */
  const restoreLocalContentToCloud = useCallback(
    async (onProgress?: (done: number, total: number) => void) => {
      const plan = buildRecoveryPlan(getAdminState().content, ALL_COURSE_IDS);
      const failed: string[] = [];
      let topics = 0;
      let questions = 0;
      let done = 0;
      const total = plan.topicCount + (plan.tips.length ? 1 : 0);
      for (const course of plan.courses) {
        pushCourseDoc(course.courseId);
        for (const t of course.topics) {
          const res = t.questions
            ? await writeTopicDoc(course.courseId, t.topic.docId, t.topic, t.questions, t.order)
            : await writeTopicMeta(course.courseId, t.topic.docId, t.topic, t.order);
          if (res.ok) {
            topics++;
            questions += t.questions?.length || 0;
          } else {
            failed.push(`${course.courseId} › ${t.topic.name}: ${res.error || 'yazılamadı'}`);
          }
          onProgress?.(++done, total);
        }
      }
      let tips = 0;
      if (plan.tips.length) {
        const res = await writeTipsDoc(plan.tips);
        if (res.ok) tips = plan.tips.length;
        else failed.push(`Hap bilgiler: ${res.error || 'yazılamadı'}`);
        onProgress?.(++done, total);
      }
      touch({
        icon: 'cloud-upload-outline',
        label: `Kurtarma: ${topics} konu, ${questions} soru buluta geri yüklendi`,
      });
      clearKpssCaches();
      await refreshAllCourses();
      await refreshTips();
      return { topics, questions, tips, failed };
    },
    [pushCourseDoc, touch, refreshAllCourses, refreshTips]
  );

  const pushMembershipPolicy = useCallback(() => {
    const st = getAdminState().settings;
    void writeMembershipPolicy({ ...st.membership, registrationOpen: st.registrationOpen });
  }, []);

  const patchSettings = useCallback(
    (patch: Partial<AdminSettings>) => {
      updateAdminSettings(patch);
      // Politika Supabase'da durur: değiştiği anda yazılır, böylece başka cihazdan
      // açılan kayıt da AYNI onay/kota kuralını görür (eskiden yalnız bu cihazın
      // ayarıydı → yönetici “onay zorunlu” yapsa bile diğer cihazlar bilmiyordu).
      if (patch.membership || 'registrationOpen' in patch) pushMembershipPolicy();
    },
    [pushMembershipPolicy]
  );

  const setCourseOrder = useCallback(
    (order: CourseId[]) => {
      const normalized = [...order.filter(id => ALL_COURSE_IDS.includes(id))];
      for (const id of ALL_COURSE_IDS) {
        if (!normalized.includes(id)) normalized.push(id);
      }
      updateAdminState(s => ({ ...s, content: { ...s.content, courseOrder: normalized } }));
      touch({ icon: 'swap-vertical-outline', label: 'Ders sırası güncellendi' });
      normalized.forEach(id => pushCourseDoc(id));
    },
    [touch]
  );

  const toggleCourseHidden = useCallback(
    (courseId: CourseId) => {
      updateAdminState(s => {
        const hidden = s.content.hiddenCourses.includes(courseId)
          ? s.content.hiddenCourses.filter(c => c !== courseId)
          : [...s.content.hiddenCourses, courseId];
        return { ...s, content: { ...s.content, hiddenCourses: hidden } };
      });
      touch({ icon: 'eye-outline', label: 'Ders görünürlüğü güncellendi' });
      pushCourseDoc(courseId);
    },
    [touch]
  );

  const renameCourse = useCallback(
    (courseId: CourseId, title: string) => {
      const trimmed = title.trim();
      updateAdminState(s => {
        const titles = { ...s.content.courseTitles };
        if (!trimmed) delete titles[courseId];
        else titles[courseId] = trimmed;
        return { ...s, content: { ...s.content, courseTitles: titles } };
      });
      touch({ icon: 'create-outline', label: 'Ders başlığı güncellendi' });
      // ANINDA Supabase: başlık ders belgesinde durur (sıra/gizlilikle aynı satır).
      pushCourseDoc(courseId);
    },
    [pushCourseDoc, touch]
  );

  const resetAllContent = useCallback(async () => {
    await resetAdminState();
    clearKpssCaches();
    await refreshAllCourses();
  }, [refreshAllCourses]);

  const exportJson = useCallback(() => JSON.stringify(getAdminState(), null, 2), []);

  const importJson = useCallback((raw: string) => {
    try {
      const parsed = JSON.parse(raw) as AdminState;
      if (!parsed || typeof parsed !== 'object' || !parsed.content) {
        return { ok: false, error: 'Geçersiz yönetim verisi.' };
      }
      writeAdminState({
        ...parsed,
        settings: { ...getAdminState().settings, ...(parsed.settings || {}) },
        users: Array.isArray(parsed.users) ? parsed.users : getAdminState().users,
        activity: Array.isArray(parsed.activity) ? parsed.activity : [],
      });
      clearKpssCaches();
      // ANINDA Supabase: geri yükleme bulutu da eski hâline getirir (yerel kopya
      // bırakmama ilkesi yedekten dönüşte de geçerlidir).
      void pushAllContentToCloud();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }, []);

  /* ---------------------------------------------------------- derived */

  const localUser = useMemo(() => {
    const base = state.users.find(u => u.isLocal) || state.users[0];
    const solved = Object.values(results).reduce((sum, r) => sum + (r.total || 0), 0);
    const net = Object.values(results).reduce((sum, r) => sum + (r.net || 0), 0);
    const favoriteCount = favorites.length;
    return {
      ...base,
      solved: solved || base.solved,
      net: Math.round(net * 10) / 10 || base.net,
      streak: streak.current || base.streak,
      note:
        base.note ||
        `${favoriteCount} favori • ${mistakes.length} hata defteri kaydı`,
    };
  }, [favorites.length, mistakes.length, results, state.users, streak.current]);

  const isVip = localUser.vip && localUser.status === 'active';

  const isVipGated = useCallback(
    (gate: VipGateKey) => !!state.settings.vipGates[gate] && !isVip,
    [isVip, state.settings.vipGates]
  );

  const featureOn = useCallback(
    (feature: FeatureKey) => state.settings.featureFlags[feature] !== false,
    [state.settings.featureFlags]
  );

  const courseTitle = useCallback(
    (courseId: CourseId, fallback: string) =>
      state.content.courseTitles[courseId] || fallback,
    [state.content.courseTitles]
  );

  const overrides = useMemo(() => countOverrides(state), [state]);

  const value = useMemo<AdminContextValue>(
    () => ({
      state,
      settings: state.settings,
      users: state.users,
      activity: state.activity,
      overrides,
      localUser,
      isVip,
      isVipGated,
      featureOn,
      maintenanceActive: state.settings.maintenance.enabled,
      announcement: state.settings.announcement,
      examDateOverride: state.settings.examDateOverride,
      courseOrder: state.content.courseOrder,
      hiddenCourses: state.content.hiddenCourses,
      courseTitle,
      topicsFor,
      addTopic,
      renameTopic,
      deleteTopic,
      moveTopic,
      setTopicOrder,
      duplicateTopic,
      sendTopicTo,
      restoreCourseTopics,
      loadQuestions,
      materializeQuestions,
      createQuestion,
      createQuestions,
      updateQuestion,
      deleteQuestion,
      deleteQuestions,
      duplicateQuestion,
      moveQuestion,
      shuffleQuestions,
      moveQuestionToTopic,
      restoreTopicQuestions,
      tips,
      addTip,
      updateTip,
      deleteTip,
      moveTip,
      restoreTips,
      addTips,
      swapTips,
      setTipsCourse,
      upsertUser,
      deleteUser,
      patchUser,
      toggleVip,
      grantVip,
      revokeVip,
      setUserRole,
      setUserStatus,
      bulkVip,
      syncCloudMembers,
      syncCloudMemberPatch,
      addLocalUsage,
      dropCloudMember,
      patchSettings,
      cloudWrite,
      retryCloudWrites,
      localRecoveryPlan,
      restoreLocalContentToCloud,
      policySource,
      pullMembershipPolicy,
      pushMembershipPolicy,
      setCourseOrder,
      toggleCourseHidden,
      renameCourse,
      resetAllContent,
      exportJson,
      importJson,
    }),
    [
      state,
      overrides,
      localUser,
      isVip,
      isVipGated,
      featureOn,
      courseTitle,
      topicsFor,
      addTopic,
      renameTopic,
      deleteTopic,
      moveTopic,
      setTopicOrder,
      duplicateTopic,
      sendTopicTo,
      restoreCourseTopics,
      loadQuestions,
      materializeQuestions,
      createQuestion,
      createQuestions,
      updateQuestion,
      deleteQuestion,
      deleteQuestions,
      duplicateQuestion,
      moveQuestion,
      shuffleQuestions,
      moveQuestionToTopic,
      restoreTopicQuestions,
      tips,
      addTip,
      updateTip,
      deleteTip,
      moveTip,
      restoreTips,
      addTips,
      swapTips,
      setTipsCourse,
      upsertUser,
      deleteUser,
      patchUser,
      toggleVip,
      grantVip,
      revokeVip,
      setUserRole,
      setUserStatus,
      bulkVip,
      syncCloudMembers,
      syncCloudMemberPatch,
      addLocalUsage,
      dropCloudMember,
      patchSettings,
      cloudWrite,
      retryCloudWrites,
      localRecoveryPlan,
      restoreLocalContentToCloud,
      policySource,
      pullMembershipPolicy,
      pushMembershipPolicy,
      setCourseOrder,
      toggleCourseHidden,
      renameCourse,
      resetAllContent,
      exportJson,
      importJson,
    ]
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
};

export const useAdmin = (): AdminContextValue => {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error('useAdmin must be used inside AdminProvider');
  }
  return ctx;
};

export { questionKey };
