// Hap bilgiler: her dersin kartları ayrı destede; karışık deste; misafire her dersten 3 kart.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const bundle = (entry, out) =>
  execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', '--platform=neutral', `--outfile=${out}`, '--log-level=error']);
bundle('lib/tipCourse.ts', '/tmp/tipCourseBundle.mjs');
bundle('lib/tipAccess.ts', '/tmp/tipAccessBundle2.mjs');
bundle('lib/tipCard.ts', '/tmp/tipCardBundle2.mjs');
const C = await import(`/tmp/tipCourseBundle.mjs?${Date.now()}`);
const A = await import(`/tmp/tipAccessBundle2.mjs?${Date.now()}`);
const K = await import(`/tmp/tipCardBundle2.mjs?${Date.now()}`);

/* 1) Etiket kodlama / çözme */
const raw = 'Kurtuluş Savaşı’nın ilk cepheleri: Güney (Kilikya), Doğu, Sarıkamış';
const enc = C.encodeTip('tarih', raw);
assert.equal(enc, `[ders:tarih] ${raw}`);
assert.deepEqual(C.decodeTip(enc), { courseId: 'tarih', text: raw });
assert.deepEqual(C.decodeTip(raw), { courseId: null, text: raw }, 'etiketsiz eski madde');
assert.equal(C.encodeTip('cografya', enc), `[ders:cografya] ${raw}`, 'ders değişince eski etiket atılır');
assert.equal(C.encodeTip(null, enc), raw, 'ders kaldırılınca düz metin');
assert.equal(C.encodeTip('tarih', '   '), '', 'boş metin');
assert.equal(C.tipText(enc), raw);
assert.equal(C.tipKey(enc), C.tipKey(C.encodeTip('turkce', raw)), 'öğrendim anahtarı dersten bağımsız');
assert.equal(C.tipKey(enc), raw, 'eski (etiketsiz) işaretlerle aynı anahtar');
assert.equal(C.maxTipTextLength('tarih'), 600 - '[ders:tarih] '.length);
assert.equal(C.maxTipTextLength(null), 600);

/* 2) Kart ayrıştırma etiketten etkilenmez (etiketteki “:” ayraç değildir) */
assert.deepEqual(K.parseTipCard(enc), { question: 'Kurtuluş Savaşı’nın ilk cepheleri?', answer: 'Güney (Kilikya), Doğu, Sarıkamış' });
assert.equal(K.parseTipCard('[ders:tarih] Düz bilgi metni'), null, 'etiketli düz kart');

/* 3) Desteler */
const known = ['tarih', 'cografya', 'turkce', 'vatandaslik', 'guncel'];
const courses = [
  { id: 'cografya', title: 'Coğrafya' },
  { id: 'tarih', title: 'Tarih' },
  { id: 'turkce', title: 'Türkçe' },
  { id: 'vatandaslik', title: 'Vatandaşlık' },
  { id: 'guncel', title: 'Güncel' },
];
const tips = [
  C.encodeTip('tarih', 'T1: a'), C.encodeTip('cografya', 'C1: b'), 'Eski madde: c',
  C.encodeTip('tarih', 'T2: d'), C.encodeTip('guncel', 'G1: e'), '[ders:bilinmeyen] U1: f',
  C.encodeTip('tarih', 'T3: g'), C.encodeTip('tarih', 'T4: h'), C.encodeTip('tarih', 'T5: i'),
];
let decks = C.buildTipDecks(tips, courses, known, []);
assert.deepEqual(decks.map(d => d.key), ['cografya', 'tarih', 'guncel', 'genel'], 'ders sırası, boş desteler yok, Genel sonda');
assert.deepEqual(decks.find(d => d.key === 'tarih').tips.map(C.tipText), ['T1: a', 'T2: d', 'T3: g', 'T4: h', 'T5: i'], 'yönetici sırası korunur');
assert.deepEqual(decks.find(d => d.key === 'genel').tips.map(C.tipText), ['Eski madde: c', 'U1: f'], 'etiketsiz ve bilinmeyen ders → Genel');
assert.equal(decks.find(d => d.key === 'tarih').title, 'Tarih');
decks = C.buildTipDecks(tips, courses, known, ['guncel']);
assert.ok(!decks.some(d => d.key === 'guncel'), 'gizli dersin destesi görünmez');
assert.ok(!decks.find(d => d.key === 'genel').tips.some(t => C.tipText(t) === 'G1: e'), 'gizli dersin kartı Genel’e düşmez');

/* 4) Karışık deste: tarafsız karıştırma, kaynak değişmez */
const src = [...Array(20).keys()];
const pos = new Array(20).fill(0);
for (let t = 0; t < 20000; t++) pos[C.shuffleTips(src).indexOf(0)]++;
for (const c of pos) assert.ok(Math.abs(c / 20000 - 0.05) < 0.012, 'karıştırma tarafsız');
assert.deepEqual(src, [...Array(20).keys()]);

/* 5) Misafir: her dersten ilk 3 kart */
const guest = A.tipsVisibleTo(tips, false);
assert.deepEqual(guest.filter(t => C.tipCourseOf(t) === 'tarih').map(C.tipText), ['T1: a', 'T2: d', 'T3: g'], 'Tarih’ten ilk 3');
assert.equal(guest.filter(t => C.tipCourseOf(t) === 'cografya').length, 1);
assert.equal(A.hiddenTipCount(tips, false), 2, 'yalnız Tarih’in 4. ve 5. kartı gizli');
assert.deepEqual(A.tipsVisibleTo(tips, true), tips, 'üye tümünü görür');
assert.equal(A.hiddenTipCount(tips, true), 0);

/* 6) Ekran sözleşmeleri */
const screen = readFileSync('screens/TipsScreen.tsx', 'utf8');
assert.match(screen, /buildTipDecks\(tipsVisibleTo\(allTips, signedIn\)/, 'desteler misafir sınırıyla');
assert.match(screen, /testID="tip-deck-chips"/, 'ders seçici');
assert.match(screen, /selectDeck\(MIXED_DECK\)/, 'tüm dersler karışık seçeneği');
assert.match(screen, /DECK_STORAGE_KEY/, 'son seçilen deste hatırlanır');
assert.match(screen, /: decks\[0\]\?\.key \?\? null/, 'varsayılan ilk ders');
assert.ok(!/learnedTips\[(tip|item|currentTip|t)\]/.test(screen), 'işaretler tipKey ile');
const home = readFileSync('screens/HomeScreen.tsx', 'utf8');
assert.match(home, /\{tipText\(currentTip\)\}/, 'ana ekranda etiket görünmez');
assert.match(home, /savedTips\[tipKey\(currentTip\)\]/);
const admin = readFileSync('screens/AdminTipsScreen.tsx', 'utf8');
assert.match(admin, /testID="admin-tip-course-filter"/, 'panelde ders süzgeci');
assert.match(admin, /admin\.addTip\(encoded/, 'yeni madde derse bağlanır');
assert.match(admin, /admin\.addTips\(bulkLines\.map\(l => encodeTip\(bulkCourse, l\)\)\)/, 'toplu ekleme');
assert.match(admin, /admin\.setTipsCourse\(/, 'ders seçilmemişleri taşıma');
assert.match(admin, /admin\.swapTips\(index, filtered\[i - 1\]\.index\)/, 'ders içi sıralama');
assert.match(readFileSync('components/TipFlashcard.tsx', 'utf8'), /\{tipText\(tip\)\}/, 'düz kartta etiket görünmez');

console.log('✓ Hap bilgiler ders ders ayrı destede; karışık deste; misafire her dersten 3 kart; panelde ders yönetimi');
