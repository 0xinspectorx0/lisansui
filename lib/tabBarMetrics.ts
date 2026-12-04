/**
 * Alt menü ölçüleri. VIP üyede profil simgesi (çember + taç) normalin 2 katı:
 * çember 24 → 48 px, taç 10 → 20 px. Simge kutusu (bottom-tabs'ta sabit 28 px)
 * değişmez; büyük çember kutunun altına hizalanıp yukarı doğru taşar. Taşan
 * kısım kadar menü yükselir ve sekmeler alta hizalanır, böylece etiketler aynı
 * çizgide kalır ve hiçbir şey kesilmez.
 */
export const TAB_BAR_BASE_HEIGHT = 64;
export const TAB_ICON_BOX = 28;

export const PROFILE_AVATAR = 24;
export const PROFILE_CROWN = 10;

export const VIP_AVATAR = PROFILE_AVATAR * 2; // 48
export const VIP_CROWN = PROFILE_CROWN * 2; // 20
/** Tacın çemberin üst kenarından yukarı taşan kısmı. */
export const VIP_CROWN_OVERHANG = 12;
/** VIP simgenin 28 px kutudan yukarı taşan toplam yüksekliği (+2 px pay). */
export const VIP_EXTRA_HEIGHT = VIP_AVATAR - TAB_ICON_BOX + VIP_CROWN_OVERHANG + 2; // 34

export function tabBarHeight(isVip: boolean, insetBottom: number): number {
  return TAB_BAR_BASE_HEIGHT + (isVip ? VIP_EXTRA_HEIGHT : 0) + insetBottom;
}

/** Menünün üst iç boşluğu: VIP'te büyük çember + taç bu boşluğa taşar. */
export function tabBarPaddingTop(isVip: boolean): number {
  return 3 + (isVip ? VIP_EXTRA_HEIGHT : 0);
}
