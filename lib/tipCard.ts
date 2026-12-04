/**
 * Hap bilgi → soru kartı.
 *
 * YAZIM TASLAĞI (yeni):
 *   Kaşgarlı Mahmut (Divan-ı Lügati't-Türk) Türk adını nasıl karşılamıştır?
 *   Cevap: Olgunluk çağı
 * “Cevap:” satırından öncesi SORU (ön yüz), sonrası CEVAP (arka yüz) olur.
 * Soru kendi yazıldığı gibi görünür; sonunda “?” yoksa eklenir. Sorunun önüne
 * isteğe bağlı “Soru:” yazılabilir, kartta gösterilmez. “Cevap:” aynı satırda
 * “?” işaretinden hemen sonra da gelebilir (“…karşılamıştır? Cevap: …”).
 *
 * ESKİ BİÇİM (geriye dönük, kayıtlı maddeler bozulmasın diye):
 *   `Kurtuluş Savaşı’nın ilk cepheleri: Güney (Kilikya), Doğu, Sarıkamış`
 * “Cevap:” yoksa ilk “:” ayraçtır; öncesi soru (“:” yerine “?”), sonrası cevap.
 * Saat/oran gibi rakamlar arasındaki iki nokta (“19:30”, “1:2”) ayraç sayılmaz.
 *
 * Soru ya da cevap boşsa kart düz bilgi kartı olarak kalır (null).
 */
import { tipText } from './tipCourse';

export interface TipCard {
  question: string;
  answer: string;
}

const isDigit = (c: string | undefined) => !!c && c >= '0' && c <= '9';

export function tipSeparatorIndex(text: string): number {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== ':') continue;
    if (isDigit(text[i - 1]) && isDigit(text[i + 1])) continue;
    return i;
  }
  return -1;
}

/** Satır başında (ya da “?” işaretinden hemen sonra) “Cevap:” etiketi. */
const ANSWER_LABEL = /(^|\n|[?？])[ \t]*cevap[ \t]*[:：]/iu;
/** Satır başı “Cevap:” — toplu eklemede kartın bittiği satır. */
const ANSWER_LINE = /^[ \t]*cevap[ \t]*[:：]/iu;
const QUESTION_LABEL = /^[ \t]*soru[ \t]*[:：][ \t]*/iu;

const finishQuestion = (q: string) => {
  const t = q.trim();
  if (/[?？]$/u.test(t)) return t;
  const head = t.replace(/[\s.:：\-–—]+$/u, '').trim();
  return head ? `${head}?` : '';
};

export function parseTipCard(text: string): TipCard | null {
  // Ders etiketi (“[ders:tarih] ”) varsa önce atılır; etiketteki “:” ayraç değildir.
  const raw = tipText(String(text ?? '')).replace(/\r\n?/g, '\n');

  const m = ANSWER_LABEL.exec(raw);
  if (m) {
    const keep = m[1] === '?' || m[1] === '？' ? 1 : 0;
    const question = finishQuestion(raw.slice(0, m.index + keep).replace(QUESTION_LABEL, ''));
    const answer = raw.slice(m.index + m[0].length).trim();
    if (!question || !answer) return null;
    return { question, answer };
  }

  const at = tipSeparatorIndex(raw);
  if (at < 0) return null;
  // Sorunun sonundaki boşluk / “?” / “.” / “:” / “-” temizlenip tek “?” eklenir.
  const head = raw.slice(0, at).replace(/[\s?？.:：\-–—]+$/u, '').trim();
  const answer = raw.slice(at + 1).trim();
  if (!head || !answer) return null;
  return { question: `${head}?`, answer };
}

/**
 * Toplu ekleme metnini kartlara böler.
 * - Her kart: bir (ya da birkaç) soru satırı + “Cevap:” satırı. Kart “Cevap:”
 *   satırında biter; kartlar arasındaki boş satır isteğe bağlıdır.
 * - “Cevap:” satırı gelmeden boş satıra/metnin sonuna ulaşan satırlar her biri
 *   ayrı madde olur (eski tek satırlık “Soru: Cevap” biçimi de böylece çalışır).
 * - Önünde soru olmayan “Cevap:” satırları `orphans` içinde döner.
 */
export function splitTipBlocks(text: string): { items: string[]; orphans: string[] } {
  const items: string[] = [];
  const orphans: string[] = [];
  let buf: string[] = [];
  const flushLoose = () => {
    items.push(...buf);
    buf = [];
  };
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      flushLoose();
      continue;
    }
    if (ANSWER_LINE.test(line)) {
      if (buf.length) items.push([...buf, line].join('\n'));
      else orphans.push(line);
      buf = [];
      continue;
    }
    buf.push(line);
  }
  flushLoose();
  return { items, orphans };
}
