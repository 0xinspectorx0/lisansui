/**
 * Hap bilgi erişimi: üye olmayanlar (giriş yapmamış misafirler) her dersin
 * yalnız ilk GUEST_TIP_LIMIT kartını görür — Hap Bilgiler sekmesinde de ana
 * ekrandaki kutuda da. Dersi olmayan maddeler (Genel) de ayrı bir deste sayılır.
 * Üyeler listenin tamamını görür.
 */
import { GENERAL_DECK, tipCourseOf } from './tipCourse';

export const GUEST_TIP_LIMIT = 3;

const groupOf = (tip: string) => tipCourseOf(tip) ?? GENERAL_DECK;

/** Misafire her desteden ilk GUEST_TIP_LIMIT madde; yöneticinin sırası korunur. */
export function tipsVisibleTo(tips: readonly string[], signedIn: boolean): string[] {
  if (signedIn) return [...tips];
  const seen = new Map<string, number>();
  return tips.filter(tip => {
    const g = groupOf(tip);
    const n = seen.get(g) ?? 0;
    seen.set(g, n + 1);
    return n < GUEST_TIP_LIMIT;
  });
}

/** Misafirden gizlenen kart sayısı (üyeyse 0). */
export function hiddenTipCount(tips: readonly string[], signedIn: boolean): number {
  return signedIn ? 0 : tips.length - tipsVisibleTo(tips, false).length;
}
