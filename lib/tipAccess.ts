/**
 * Hap bilgi erişimi: üye olmayanlar (giriş yapmamış misafirler) yalnız ilk
 * GUEST_TIP_LIMIT kartı görür — Hap Bilgiler sekmesinde de ana ekrandaki
 * kutuda da. Üyeler listenin tamamını görür.
 */
export const GUEST_TIP_LIMIT = 3;

export function tipsVisibleTo(tips: readonly string[], signedIn: boolean): string[] {
  return signedIn ? [...tips] : tips.slice(0, GUEST_TIP_LIMIT);
}

/** Misafirden gizlenen kart sayısı (üyeyse 0). */
export function hiddenTipCount(tips: readonly string[], signedIn: boolean): number {
  return signedIn ? 0 : Math.max(0, tips.length - GUEST_TIP_LIMIT);
}
