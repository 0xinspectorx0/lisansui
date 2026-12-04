import { useMemo } from 'react';
import { COURSES, COURSE_LIST } from './theme';
import { useAdmin } from './AdminContext';
import type { CourseId } from './types';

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
    };
  }, [admin.courseOrder, admin.courseTitle, admin.hiddenCourses]);
}
