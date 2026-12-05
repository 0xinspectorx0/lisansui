/**
 * Hap bilgi → ders eşlemesi.
 *
 * Veritabanı biçimi değişmez (tips tablosu yalnız metin tutar). Maddenin dersi,
 * metnin başına eklenen görünmez bir etiketle saklanır:
 *
 *   "[ders:tarih] Kurtuluş Savaşı’nın ilk cepheleri: Güney (Kilikya), Doğu, Sarıkamış"
 *   "[ders:tarih|konu:admin_mhx1k2] Kaşgarlı Mahmut … karşılamıştır?\nCevap: Olgunluk çağı"
 *
 * `konu:` isteğe bağlıdır ve dersin konularından birinin docId’sidir (konu adı
 * değişse de kart bağlı kalır). Kartın üstünde konunun adı gösterilir.
 *
 * Etiket kullanıcıya hiçbir zaman gösterilmez (tipText). Etiketi olmayan eski
 * maddeler "Genel" destesinde görünür; yönetici panelinden derse atanabilir.
 * Öğrendim / kaydettim işaretleri etiketsiz metne bağlıdır (tipKey), bu yüzden
 * bir maddenin dersi değişse de işaretler korunur.
 */

/** Veritabanının madde başına kabul ettiği en uzun metin (etiket dahil). */
export const TIP_MAX_LENGTH = 600;

/** Dersi olmayan (ya da dersi artık bulunmayan) maddelerin destesi. */
export const GENERAL_DECK = 'genel';
export const GENERAL_DECK_TITLE = 'Genel';

/** Tüm derslerin karışık destesi (kullanıcı tarafı). */
export const MIXED_DECK = 'karisik';

const PREFIX_RE = /^\[ders:([a-z0-9_-]{1,32})(?:\|konu:([A-Za-z0-9_.-]{1,64}))?\]\s*/i;

export interface DecodedTip {
  courseId: string | null;
  topicId: string | null;
  text: string;
}

export function decodeTip(raw: string): DecodedTip {
  const s = String(raw ?? '');
  const m = PREFIX_RE.exec(s);
  if (!m) return { courseId: null, topicId: null, text: s.trim() };
  return { courseId: m[1].toLowerCase(), topicId: m[2] || null, text: s.slice(m[0].length).trim() };
}

/** Ekranda gösterilecek metin (ders etiketi olmadan). */
export function tipText(raw: string): string {
  return decodeTip(raw).text;
}

/** Öğrendim / kaydettim anahtarı: etiketsiz metin (ders değişse de korunur). */
export function tipKey(raw: string): string {
  return decodeTip(raw).text;
}

export function tipCourseOf(raw: string): string | null {
  return decodeTip(raw).courseId;
}

export function tipTopicOf(raw: string): string | null {
  return decodeTip(raw).topicId;
}

/** Görünmez etiket (sonundaki boşluk dahil); ders yoksa boş. Konu yalnız dersle birlikte yazılır. */
export function tipPrefix(courseId: string | null | undefined, topicId?: string | null): string {
  if (!courseId) return '';
  return topicId ? `[ders:${courseId}|konu:${topicId}] ` : `[ders:${courseId}] `;
}

/** Metni verilen derse (ve isteğe bağlı konuya) bağlar; metindeki eski etiket (varsa) atılır. */
export function encodeTip(
  courseId: string | null | undefined,
  text: string,
  topicId?: string | null
): string {
  const body = tipText(text);
  if (!body) return '';
  return `${tipPrefix(courseId, topicId)}${body}`;
}

/** Buluta yazılacak toplam uzunluk (etiket dahil). */
export function encodedTipLength(
  courseId: string | null | undefined,
  text: string,
  topicId?: string | null
): number {
  return encodeTip(courseId, text, topicId).length;
}

/** Ders/konu başına izin verilen en uzun metin (etiket payı düşülmüş). */
export function maxTipTextLength(courseId: string | null | undefined, topicId?: string | null): number {
  return TIP_MAX_LENGTH - tipPrefix(courseId, topicId).length;
}

/**
 * Maddenin destesi: bilinen bir dersse o ders, değilse Genel.
 * `knownCourseIds` gizli dersleri de içermeli; gizli derslerin maddeleri
 * Genel'e düşmesin diye (görünürlüğü ayrıca `hiddenCourseIds` belirler).
 */
export function tipDeckOf(raw: string, knownCourseIds: readonly string[]): string {
  const id = tipCourseOf(raw);
  return id && knownCourseIds.includes(id) ? id : GENERAL_DECK;
}

export interface TipDeck {
  key: string;
  title: string;
  tips: string[];
}

/**
 * Kullanıcıya gösterilecek desteler: ders sırasıyla (gizli dersler hariç),
 * sonda Genel. Boş desteler atlanır. Her destede yöneticinin sırası korunur.
 */
export function buildTipDecks(
  tips: readonly string[],
  courses: readonly { id: string; title: string }[],
  knownCourseIds: readonly string[],
  hiddenCourseIds: readonly string[] = []
): TipDeck[] {
  const byDeck = new Map<string, string[]>();
  for (const tip of tips) {
    const deck = tipDeckOf(tip, knownCourseIds);
    if (deck !== GENERAL_DECK && hiddenCourseIds.includes(deck)) continue;
    const list = byDeck.get(deck);
    if (list) list.push(tip);
    else byDeck.set(deck, [tip]);
  }
  const out: TipDeck[] = [];
  for (const c of courses) {
    if (hiddenCourseIds.includes(c.id)) continue;
    const list = byDeck.get(c.id);
    if (list && list.length) out.push({ key: c.id, title: c.title, tips: list });
  }
  const general = byDeck.get(GENERAL_DECK);
  if (general && general.length) out.push({ key: GENERAL_DECK, title: GENERAL_DECK_TITLE, tips: general });
  return out;
}

/**
 * `list`i önceden karıştırılmış `order` sırasına dizer: sırada olan kartlar o
 * sırayla, sırada olmayanlar (sonradan eklenenler) sona gelir; `order`da olup
 * listede olmayanlar düşer. Aynı metin birden çok kez varsa hepsi korunur.
 */
export function orderLike<T>(list: readonly T[], order: readonly T[]): T[] {
  const rank = new Map<T, number>();
  order.forEach((t, i) => {
    if (!rank.has(t)) rank.set(t, i);
  });
  const known = list.filter(t => rank.has(t));
  const fresh = list.filter(t => !rank.has(t));
  return [...known.sort((a, b) => rank.get(a)! - rank.get(b)!), ...fresh];
}

/** Tarafsız karıştırma (Fisher–Yates); kaynak dizi değişmez. */
export function shuffleTips<T>(list: readonly T[], random: () => number = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* ------------------------------------------------------- konu seçici (kullanıcı) */

/** Konu seçicide “tüm konular” ve “konusu olmayanlar” anahtarları. */
export const ALL_TOPICS = '__tum__';
export const NO_TOPIC_KEY = '__konusuz__';

export interface TipTopicOption {
  key: string;
  label: string;
  count: number;
}

/**
 * Kartın seçicideki konu anahtarı: etiketteki konu dersin konu listesinde
 * varsa o, yoksa (konusuz ya da silinmiş konu) NO_TOPIC_KEY.
 */
export function tipTopicKey(raw: string, topicIds: ReadonlySet<string>): string {
  const id = tipTopicOf(raw);
  return id && topicIds.has(id) ? id : NO_TOPIC_KEY;
}

/**
 * Bir destenin konu seçenekleri: “Tüm konular”, ardından kartı olan konular
 * (dersin konu sırasıyla), en sonda varsa “Konusu belirtilmemiş”.
 */
export function buildTopicOptions(
  deckTips: readonly string[],
  topics: readonly { docId: string; name: string }[]
): TipTopicOption[] {
  const ids = new Set(topics.map(t => t.docId));
  const counts = new Map<string, number>();
  for (const tip of deckTips) {
    const k = tipTopicKey(tip, ids);
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const out: TipTopicOption[] = [{ key: ALL_TOPICS, label: 'Tüm konular', count: deckTips.length }];
  for (const t of topics) {
    const c = counts.get(t.docId) || 0;
    if (c > 0) out.push({ key: t.docId, label: t.name, count: c });
  }
  const none = counts.get(NO_TOPIC_KEY) || 0;
  if (none > 0) out.push({ key: NO_TOPIC_KEY, label: 'Konusu belirtilmemiş', count: none });
  return out;
}

/** Seçilen konunun kartları (ALL_TOPICS ya da geçersiz seçim → hepsi). */
export function filterTipsByTopic(
  deckTips: readonly string[],
  key: string | null | undefined,
  topics: readonly { docId: string }[]
): string[] {
  if (!key || key === ALL_TOPICS) return [...deckTips];
  const ids = new Set(topics.map(t => t.docId));
  if (key !== NO_TOPIC_KEY && !ids.has(key)) return [...deckTips];
  return deckTips.filter(t => tipTopicKey(t, ids) === key);
}
