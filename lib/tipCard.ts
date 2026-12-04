/**
 * Hap bilgi → soru kartı.
 *
 * Kayıt biçimi DEĞİŞMEZ: `Kurtuluş Savaşı’nın ilk cepheleri: Güney (Kilikya), Doğu, Sarıkamış`
 * İlk “:” işaretinden öncesi SORU, sonrası CEVAP olur. Ekranda “:” yerine “?” görünür:
 *   ön yüz  → “Kurtuluş Savaşı’nın ilk cepheleri?”
 *   arka yüz → “Güney (Kilikya), Doğu, Sarıkamış”
 *
 * Saat/oran gibi rakamlar arasındaki iki nokta (“19:30”, “1:2”) ayraç sayılmaz.
 * Ayraç yoksa ya da iki taraftan biri boşsa kart düz bilgi kartı olarak kalır (null).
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

export function parseTipCard(text: string): TipCard | null {
  // Ders etiketi ("[ders:tarih] ") varsa önce atılır; etiketteki ":" ayraç değildir.
  const raw = tipText(String(text ?? ''));
  const at = tipSeparatorIndex(raw);
  if (at < 0) return null;
  // Sorunun sonundaki boşluk / “?” / “.” / “:” / “-” temizlenip tek “?” eklenir.
  const head = raw.slice(0, at).replace(/[\s?？.:：\-–—]+$/u, '').trim();
  const answer = raw.slice(at + 1).trim();
  if (!head || !answer) return null;
  return { question: `${head}?`, answer };
}
