// Hap bilgi soru kartı: “Soru: Cevap” → ön yüz “Soru?”, arka yüz “Cevap”;
// kart dokununca döner, “Öğrendim” cevabın altında.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

execFileSync('npx', ['esbuild', 'lib/tipCard.ts', '--bundle', '--format=esm', '--platform=neutral', '--outfile=/tmp/tipCardBundle.mjs', '--log-level=error']);
const { parseTipCard } = await import(`/tmp/tipCardBundle.mjs?${Date.now()}`);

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

// Ekran sözleşmesi: kart bileşeni kullanılır; “Öğrendim” yalnız arka yüzde (ya da düz kartta).
const screen = readFileSync('screens/TipsScreen.tsx', 'utf8');
assert.match(screen, /<TipFlashcard\b/, 'Hap Bilgiler kart görünümü TipFlashcard kullanır');
const card = readFileSync('components/TipFlashcard.tsx', 'utf8');
assert.equal((card.match(/<View style=\{styles\.learnedWrap\}>\{learnedButton\}<\/View>/g) || []).length, 2, 'Öğrendim yalnız cevap yüzünde ve düz kartta, metnin hemen altında');
assert.ok(card.indexOf('testID="tip-answer"') < card.lastIndexOf('{learnedButton}'), 'Öğrendim cevabın altında');
assert.match(card, /rotateY/, 'kart dönme animasyonu');

console.log('✓ Hap bilgi soru kartı: “Soru: Cevap” → ön yüz “Soru?”, dokununca cevap + Öğrendim');
