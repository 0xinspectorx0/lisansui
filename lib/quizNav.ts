/**
 * Test ekranındaki soru numarası şeridinin ölçüleri (saf TS — node'da test edilir:
 * scripts/quiz-layout.test.mjs).
 *
 * En fazla NAV_VISIBLE (20) numara şerit genişliğine TAM sığar; daha fazla soru
 * varsa kutu genişliği aynı kalır ve şerit yatay kaydırılır (webde fare tekerleği).
 * Dar telefonlarda (< 400px, < 340px) aralık ve kenar boşluğu küçülür ki 320px'te bile
 * 20 numara sığsın.
 */
export const NAV_VISIBLE = 20;
export const NAV_DOT_MIN = 12;
export const NAV_DOT_MAX = 34;

export interface NavMetrics {
  /** Numara kutusu genişliği (px). */
  dot: number;
  /** Kutular arası boşluk. */
  gap: number;
  /** Şeridin yatay iç boşluğu (her iki yanda). */
  pad: number;
  /** Numara yazı boyutu. */
  font: number;
  /** 20'den fazla soru → yatay kaydırma. */
  scrolls: boolean;
}

export function navMetrics(stripWidth: number, total: number): NavMetrics {
  const tiny = stripWidth > 0 && stripWidth < 340;
  const narrow = stripWidth > 0 && stripWidth < 400;
  const gap = tiny ? 1 : narrow ? 2 : 4;
  const pad = tiny ? 6 : narrow ? 8 : 10;
  const count = Math.max(1, Math.min(total, NAV_VISIBLE));
  const fit = stripWidth ? Math.floor((stripWidth - pad * 2 - gap * (count - 1)) / count) : 30;
  const dot = Math.max(NAV_DOT_MIN, Math.min(NAV_DOT_MAX, fit));
  const font = dot < 15 ? 9 : dot < 20 ? 10 : dot < 26 ? 11 : 12;
  return { dot, gap, pad, font, scrolls: total > NAV_VISIBLE };
}

/** Geçerli soruyu şeridin ortasına getiren kaydırma konumu. */
export function navScrollX(index: number, m: NavMetrics, stripWidth: number): number {
  return Math.max(0, m.pad + index * (m.dot + m.gap) - (stripWidth - m.dot) / 2);
}
