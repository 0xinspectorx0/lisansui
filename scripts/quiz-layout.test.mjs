// Test ekranı: (1) soru numarası şeridi 20 numaraya kadar ekrana sığar, fazlası
// yatay kaydırılır (webde fare tekerleği); (2) öncüller alt alta, aralarında boşluk yok.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import Yoga from 'yoga-layout';

const bundle = (entry, out) => {
  execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', '--platform=neutral', `--outfile=${out}`, '--log-level=error']);
  return import(out);
};
const nav = await bundle('lib/quizNav.ts', '/tmp/quizNavBundle.mjs');
const text = await bundle('lib/textUtils.ts', '/tmp/textUtilsBundle.mjs');
const { NAV_VISIBLE, navMetrics, navScrollX } = nav;
const f = text.formatQuestionLayout;

/* ------------------------------------------------ (1) numara şeridi */
assert.equal(NAV_VISIBLE, 20);
// Telefon genişlikleri + web çerçevesi (480px, components/ModalFrame APP_FRAME_MAX_WIDTH).
for (const width of [320, 360, 375, 390, 414, 430, 480]) {
  for (const total of [5, 10, 20, 21, 40, 120]) {
    const m = navMetrics(width, total);
    const shown = Math.min(total, NAV_VISIBLE);
    // Yoga ile gerçek yerleşim: şerit içeriği (padding + gap + kutular).
    const root = Yoga.Node.create();
    root.setWidth(width);
    root.setFlexDirection(Yoga.FLEX_DIRECTION_ROW);
    root.setPadding(Yoga.EDGE_HORIZONTAL, m.pad);
    root.setGap(Yoga.GUTTER_ALL, m.gap);
    root.setOverflow(Yoga.OVERFLOW_SCROLL);
    for (let i = 0; i < total; i++) {
      const n = Yoga.Node.create();
      n.setWidth(m.dot);
      n.setHeight(28);
      n.setFlexShrink(0);
      root.insertChild(n, i);
    }
    root.calculateLayout(undefined, undefined, Yoga.DIRECTION_LTR);
    const lastVisible = root.getChild(shown - 1);
    assert.ok(
      lastVisible.getComputedLeft() + lastVisible.getComputedWidth() <= width - m.pad + 0.01,
      `${width}px / ${total} soru: ilk ${shown} numara ekrana sığıyor (kutu ${m.dot}px)`
    );
    if (total > NAV_VISIBLE) {
      const next = root.getChild(NAV_VISIBLE);
      assert.ok(next.getComputedLeft() + next.getComputedWidth() > width - m.pad, `${width}px: 21. numara kaydırınca görünüyor`);
      assert.ok(m.scrolls, 'kaydırma açık');
    } else assert.ok(!m.scrolls, `${total} soruda kaydırma kapalı`);
    assert.ok(m.dot >= 12, `${width}px: kutu dokunulabilir genişlikte (${m.dot}px)`);
    // "20" yazısı (kalın, ~0.62em/hane) kutunun iç genişliğine (kenarlık 1+1) sığar.
    assert.ok(2 * 0.62 * m.font <= m.dot - 2, `${width}px: iki haneli numara kutuya sığıyor (font ${m.font}, kutu ${m.dot})`);
    root.freeRecursive();
  }
}
assert.equal(navMetrics(390, 40).dot, navMetrics(390, 20).dot, '20 üstünde kutu boyu sabit (20 görünür, kalanı kaydırılır)');
assert.equal(navScrollX(0, navMetrics(400, 40), 400), 0, 'ilk soruda şerit başta');
assert.ok(navScrollX(30, navMetrics(400, 40), 400) > 0, 'ileri sorularda şerit kayar');

const quiz = readFileSync('screens/QuizScreen.tsx', 'utf8');
const strip = readFileSync('components/QuestionNavStrip.tsx', 'utf8');
assert.match(quiz, /<QuestionNavStrip[\s\S]*onSelect=\{goToQuestion\}/, 'test ekranı numara şeridi bileşenini kullanıyor');
assert.doesNotMatch(quiz, /addEventListener\('wheel'/, 'tekerlek mantığı tek yerde (bileşende)');
assert.match(strip, /getScrollableNode/, 'web: kaydırılabilir DOM düğümü alınıyor');
assert.match(strip, /const setScrollRef = useCallback\(/, 'dinleyici ref oluştuğu anda bağlanıyor (effect zamanlamasına bağlı değil)');
assert.match(strip, /addEventListener\('wheel', onWheel, \{ passive: false \}\)/, 'fare tekerleği dinleniyor — tıklama gerekmez (passive:false → preventDefault)');
assert.match(strip, /node\.scrollLeft = before \+ step/, 'dikey tekerlek yatay kaydırmaya çevriliyor');
assert.match(strip, /if \(node\.scrollLeft !== before\) e\.preventDefault\(\)/, 'şerit uçtayken sayfa kaydırması kilitlenmiyor');
assert.match(strip, /wheelCleanup\.current\?\.\(\)/, 'dinleyici temizleniyor');
assert.match(strip, /horizontal\s+scrollEnabled=\{nav\.scrolls\}/, 'mobil: 20 üstünde parmakla sürükleyerek kaydırma açık');
assert.match(strip, /width: nav\.dot/, 'kutu genişliği şerit genişliğinden hesaplanıyor');
assert.match(strip, /onLayout=\{e => setWidth/, 'şerit genişliği ölçülüyor');
console.log('✓ Numara şeridi: 20 numara sığar, fazlası tekerlek (tıklamadan) / sürükleme ile kaydırılır');

/* ------------------------------------------------ (2) öncüller */
const want = 'Bazı gelişmeler şunlardır:\n\nI. İlk para basılmıştır.\nII. İlk medrese açılmıştır.\nIII. Rumeli’ye geçilmiştir.\n\nYukarıdakilerden hangileri doğrudur?';
assert.equal(f('Bazı gelişmeler şunlardır: I. İlk para basılmıştır. II. İlk medrese açılmıştır. III. Rumeli’ye geçilmiştir.\n\nYukarıdakilerden hangileri doğrudur?'), want, 'tek satıra birleşmiş öncüller alt alta');
assert.equal(f('Bazı gelişmeler şunlardır: I. İlk para basılmıştır. II. İlk medrese açılmıştır. III. Rumeli’ye geçilmiştir. Yukarıdakilerden hangileri doğrudur?'), want, 'son öncüle yapışık soru cümlesi ayrılıyor');
assert.equal(f('Bazı gelişmeler şunlardır:\n\nI. İlk para basılmıştır.\n\nII. İlk medrese açılmıştır.\n\nIII. Rumeli’ye geçilmiştir.\n\nYukarıdakilerden hangileri doğrudur?'), want, 'öncüller arasındaki boş satırlar kalkıyor');
assert.equal(f(want), want, 'zaten doğru biçim değişmiyor');
assert.equal(f('Gelişmeler şunlardır: I. Orhan Bey dönemi. II. Rumeli’ye ilk geçiş I. Murat döneminde olmuştur.\n\nHangileri doğrudur?'),
  'Gelişmeler şunlardır:\n\nI. Orhan Bey dönemi.\nII. Rumeli’ye ilk geçiş I. Murat döneminde olmuştur.\n\nHangileri doğrudur?', 'öncül içindeki "I. Murat" bölünmüyor');
for (const keep of [
  'I. ve II. Meşrutiyet dönemlerinde hangi gelişme yaşanmıştır?',
  'I. Dünya Savaşı sonrasında imzalanan antlaşmalardan hangisi II. Dünya Savaşı öncesinde de geçerliydi?',
  'Türkiye’nin başkenti neresidir?',
]) assert.equal(f(keep), keep, `öncül olmayan metin bozulmuyor: ${keep.slice(0, 30)}`);
assert.equal(f('IV. Mehmet dönemindeki ilişkiler:\n\nI. Bucaş yapılmıştır.\nII. Podolya alınmıştır.'),
  'IV. Mehmet dönemindeki ilişkiler:\n\nI. Bucaş yapılmıştır.\nII. Podolya alınmıştır.', '"IV. Mehmet" ile başlayan giriş öncül sayılmıyor');
assert.equal(f('Hangileri doğrudur?\n\n1. madde bir\n\n2. madde iki'), 'Hangileri doğrudur?\n\n1. madde bir\n2. madde iki', 'rakamlı maddeler de boşluksuz');
for (const file of ['screens/QuizScreen.tsx', 'screens/QuizResultScreen.tsx', 'screens/ReviewScreen.tsx']) {
  assert.match(readFileSync(file, 'utf8'), /formatQuestionLayout\(/, `${file}: soru metni biçimlendirilerek gösteriliyor`);
}
console.log('✓ Öncüller alt alta, aralarında boşluk yok (eski tek satırlı kayıtlar dahil)');
