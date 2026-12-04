import { useMemo } from 'react';
import { COURSES, COURSE_LIST } from './theme';
import { useAdmin } from './AdminContext';
import type { CourseId, TopicMeta } from './types';

export interface TipCourse {
  id: CourseId;
  title: string;
  hidden: boolean;
}

/**
 * Hap bilgi desteleri için ders listesi: yöneticinin ders sırası ve adlarıyla.
 * `courses` gizli dersleri de içerir (panelde gerekli); kullanıcı tarafı
 * `hiddenIds` ile süzer.
 */
export function useTipCourses() {
  const admin = useAdmin();
  return useMemo(() => {
    const ordered: CourseId[] = admin.courseOrder.length ? admin.courseOrder : COURSE_LIST.map(c => c.id);
    const courses: TipCourse[] = ordered
      .filter(id => !!COURSES[id])
      .map(id => ({
        id,
        title: admin.courseTitle(id, COURSES[id].title),
        hidden: admin.hiddenCourses.includes(id),
      }));
    return {
      courses,
      knownIds: courses.map(c => c.id as string),
      hiddenIds: admin.hiddenCourses as string[],
      titleOf: (id: string) => courses.find(c => c.id === id)?.title ?? 'Genel',
      /** Dersin konuları (yöneticinin sırası, panel taslağı dahil). */
      topicsOf: (courseId: string | null | undefined): TopicMeta[] =>
        courseId && COURSES[courseId as CourseId] ? admin.topicsFor(courseId as CourseId) : [],
      /** Kartın konusunun adı; konu yoksa ya da silinmişse null. */
      topicTitleOf: (courseId: string | null | undefined, topicId: string | null | undefined): string | null => {
        if (!courseId || !topicId || !COURSES[courseId as CourseId]) return null;
        return admin.topicsFor(courseId as CourseId).find(t => t.docId === topicId)?.name ?? null;
      },
    };
  }, [admin.courseOrder, admin.courseTitle, admin.hiddenCourses, admin.topicsFor]);
}
