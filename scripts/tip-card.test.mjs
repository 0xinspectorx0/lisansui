// Hap bilgi soru kartı. Yazım taslağı:
//   Kaşgarlı Mahmut (Divan-ı Lügati't-Türk) Türk adını nasıl karşılamıştır?
//   Cevap: Olgunluk çağı
// → ön yüz soru, arka yüz cevap. Eski tek satırlık “Soru: Cevap” biçimi de çalışır.
// Kart dokununca döner, “Öğrendim” cevabın altında.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

execFileSync('npx', ['esbuild', 'lib/tipCard.ts', '--bundle', '--format=esm', '--platform=neutral', '--outfile=/tmp/tipCardBundle.mjs', '--log-level=error']);
const { parseTipCard, splitTipBlocks } = await import(`/tmp/tipCardBundle.mjs?${Date.now()}`);

assert.deepEqual(parseTipCard('Kurtuluş Savaşı’nın ilk cepheleri: Güney (Kilikya), Doğu, Sarıkamış'), {
  question: 'Kurtuluş Savaşı’nın ilk cepheleri?',
  answer: 'Güney (Kilikya), Doğu, Sarıkamış',
});
// Yalnız İLK iki nokta ayraçtır; cevaptaki diğer “:” korunur.
assert.deepEqual(parseTipCard('Amasya Genelgesi: Ulusal egemenlik vurgusu: “Milletin istiklalini…”'), {
  question: 'Amasya Genelgesi?',
  answer: 'Ulusal egemenlik vurgusu: “Milletin istiklalini…”',
});
// Zaten “?” ile yazılmışsa çift “?” olmaz; boşluklar temizlenir.
assert.equal(parseTipCard('  TBMM ne zaman açıldı? :  23 Nisan 1920 ').question, 'TBMM ne zaman açıldı?');
assert.equal(parseTipCard('TBMM ne zaman açıldı? :  23 Nisan 1920 ').answer, '23 Nisan 1920');
// Rakamlar arasındaki iki nokta ayraç değildir.
assert.deepEqual(parseTipCard('Saat 09:05 itibarıyla ilan edilen karar: Seferberlik'), {
  question: 'Saat 09:05 itibarıyla ilan edilen karar?',
  answer: 'Seferberlik',
});
// Ayraç yok / bir taraf boş → düz bilgi kartı.
assert.equal(parseTipCard('Malazgirt Savaşı 1071’de yapılmıştır.'), null);
assert.equal(parseTipCard('Oran 1:2 olarak belirlendi.'), null);
assert.equal(parseTipCard(': yalnız cevap'), null);
assert.equal(parseTipCard('Yalnız soru:'), null);
assert.equal(parseTipCard(''), null);
// Çok satırlı cevap korunur.
assert.equal(parseTipCard('Islahat Fermanı maddeleri:\n- Eşitlik\n- Mülkiyet').answer, '- Eşitlik\n- Mülkiyet');

// ---- Yeni taslak: soru satırı + “Cevap:” satırı
const KASGARLI = "Kaşgarlı Mahmut (Divan-ı Lügati't-Türk) Türk adını nasıl karşılamıştır?\nCevap: Olgunluk çağı";
assert.deepEqual(parseTipCard(KASGARLI), {
  question: "Kaşgarlı Mahmut (Divan-ı Lügati't-Türk) Türk adını nasıl karşılamıştır?",
  answer: 'Olgunluk çağı',
});
// Ders etiketiyle ve Windows satır sonuyla da aynı.
assert.deepEqual(parseTipCard('[ders:tarih] ' + KASGARLI.replace('\n', '\r\n')), parseTipCard(KASGARLI));
// Soruda “:” olabilir; ayraç “Cevap:” satırıdır.
assert.deepEqual(parseTipCard('Amasya Genelgesi’nin şu cümlesi neyi vurgular: “Milletin istiklalini…”?\nCevap: Ulusal egemenlik'), {
  question: 'Amasya Genelgesi’nin şu cümlesi neyi vurgular: “Milletin istiklalini…”?',
  answer: 'Ulusal egemenlik',
});
// Büyük/küçük harf, boşluklar, isteğe bağlı “Soru:” etiketi.
assert.deepEqual(parseTipCard('Soru: TBMM hangi tarihte açılmıştır?\n  CEVAP :  23 Nisan 1920 '), {
  question: 'TBMM hangi tarihte açılmıştır?', answer: '23 Nisan 1920',
});
// “?” yoksa eklenir; sondaki “:” “?” olur.
assert.equal(parseTipCard('Türkiye’nin en uzun nehri\nCevap: Kızılırmak').question, 'Türkiye’nin en uzun nehri?');
assert.equal(parseTipCard('Türkiye’nin en uzun nehri:\nCevap: Kızılırmak').question, 'Türkiye’nin en uzun nehri?');
// “?” sonrası aynı satırda “Cevap:”.
assert.deepEqual(parseTipCard('TBMM hangi tarihte açılmıştır? Cevap: 23 Nisan 1920'), {
  question: 'TBMM hangi tarihte açılmıştır?', answer: '23 Nisan 1920',
});
// Çok satırlı soru ve cevap korunur.
assert.deepEqual(parseTipCard('Islahat Fermanı’nın\nmaddeleri nelerdir?\nCevap: - Eşitlik\n- Mülkiyet'), {
  question: 'Islahat Fermanı’nın\nmaddeleri nelerdir?', answer: '- Eşitlik\n- Mülkiyet',
});
// Cevabın içindeki “:” ve saat korunur.
assert.equal(parseTipCard('Seferberlik ne zaman ilan edildi?\nCevap: Saat 09:05; gerekçe: savaş').answer, 'Saat 09:05; gerekçe: savaş');
// Boş taraf → düz kart.
assert.equal(parseTipCard('Cevap: yalnız cevap'), null);
assert.equal(parseTipCard('Yalnız soru?\nCevap:'), null);
// Soru içindeki “cevap” kelimesi ayraç değildir (satır başında ya da “?” sonrasında değil).
assert.deepEqual(parseTipCard('Doğru cevap: Kızılırmak'), { question: 'Doğru cevap?', answer: 'Kızılırmak' });

// ---- Toplu ekleme bölme
const bulk = splitTipBlocks(
  KASGARLI + '\n\nTBMM hangi tarihte açılmıştır?\nCevap: 23 Nisan 1920\nTürkiye’nin en uzun nehri?\ncevap: Kızılırmak\n\n' +
  'Eski biçim madde: Cevabı\nCevap: sahipsiz\n\n\nDüz bilgi satırı\n'
);
assert.deepEqual(bulk.items, [
  KASGARLI,
  'TBMM hangi tarihte açılmıştır?\nCevap: 23 Nisan 1920',
  'Türkiye’nin en uzun nehri?\ncevap: Kızılırmak',
  'Eski biçim madde: Cevabı\nCevap: sahipsiz',
  'Düz bilgi satırı',
]);
assert.deepEqual(splitTipBlocks('Cevap: üstünde soru yok\nA: B\nC: D').orphans, ['Cevap: üstünde soru yok']);
assert.deepEqual(splitTipBlocks('A: B\nC: D').items, ['A: B', 'C: D'], 'eski tek satırlık maddeler ayrı kalır');
assert.equal(splitTipBlocks('\r\n  \r\n').items.length, 0);

// Panel taslağı kullanıcının verdiği örnek.
const adminScreen = readFileSync('screens/AdminTipsScreen.tsx', 'utf8');
assert.ok(adminScreen.includes(JSON.stringify(KASGARLI)), 'panelde örnek taslak');
assert.match(adminScreen, /splitTipBlocks\(bulkText\)/, 'toplu ekleme soru + Cevap satırlarını birlikte kart yapar');

// Ekran sözleşmesi: kart bileşeni kullanılır; “Öğrendim” yalnız arka yüzde (ya da düz kartta).
const screen = readFileSync('screens/TipsScreen.tsx', 'utf8');
assert.match(screen, /<TipFlashcard\b/, 'Hap Bilgiler kart görünümü TipFlashcard kullanır');
const card = readFileSync('components/TipFlashcard.tsx', 'utf8');
assert.equal((card.match(/<View style=\{styles\.learnedWrap\}>\{learnedButton\}<\/View>/g) || []).length, 2, 'Öğrendim yalnız cevap yüzünde ve düz kartta, metnin hemen altında');
assert.ok(card.indexOf('testID="tip-answer"') < card.lastIndexOf('{learnedButton}'), 'Öğrendim cevabın altında');
assert.match(card, /rotateY/, 'kart dönme animasyonu');

console.log('✓ Hap bilgi soru kartı: soru satırı + “Cevap:” satırı (eski “Soru: Cevap” da çalışır); dokununca cevap + Öğrendim');
