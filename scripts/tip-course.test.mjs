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
assert.deepEqual(C.decodeTip(enc), { courseId: 'tarih', topicId: null, text: raw });
assert.deepEqual(C.decodeTip(raw), { courseId: null, topicId: null, text: raw }, 'etiketsiz eski madde');
assert.equal(C.encodeTip('cografya', enc), `[ders:cografya] ${raw}`, 'ders değişince eski etiket atılır');
assert.equal(C.encodeTip(null, enc), raw, 'ders kaldırılınca düz metin');
assert.equal(C.encodeTip('tarih', '   '), '', 'boş metin');
assert.equal(C.tipText(enc), raw);
assert.equal(C.tipKey(enc), C.tipKey(C.encodeTip('turkce', raw)), 'öğrendim anahtarı dersten bağımsız');
assert.equal(C.tipKey(enc), raw, 'eski (etiketsiz) işaretlerle aynı anahtar');
assert.equal(C.maxTipTextLength('tarih'), 600 - '[ders:tarih] '.length);
assert.equal(C.maxTipTextLength(null), 600);

/* 1b) Konu etiketi: [ders:tarih|konu:<docId>] */
const KASGARLI = "Kaşgarlı Mahmut (Divan-ı Lügati't-Türk) Türk adını nasıl karşılamıştır?\nCevap: Olgunluk çağı";
const encT = C.encodeTip('tarih', KASGARLI, 'admin_mhx1k2');
assert.equal(encT, `[ders:tarih|konu:admin_mhx1k2] ${KASGARLI}`);
assert.deepEqual(C.decodeTip(encT), { courseId: 'tarih', topicId: 'admin_mhx1k2', text: KASGARLI });
assert.equal(C.tipTopicOf(encT), 'admin_mhx1k2');
assert.equal(C.tipCourseOf(encT), 'tarih');
assert.equal(C.tipText(encT), KASGARLI, 'konu etiketi de görünmez');
assert.equal(C.tipKey(encT), C.tipKey(C.encodeTip('tarih', KASGARLI)), 'öğrendim anahtarı konudan bağımsız');
assert.equal(C.encodeTip('cografya', encT), `[ders:cografya] ${KASGARLI}`, 'ders değişince eski konu atılır');
assert.equal(C.encodeTip('tarih', encT, 'islamiyet_oncesi_turk_tarihi'), `[ders:tarih|konu:islamiyet_oncesi_turk_tarihi] ${KASGARLI}`);
assert.equal(C.encodeTip(null, KASGARLI, 'admin_x'), KASGARLI, 'ders yoksa konu yazılmaz');
assert.equal(C.maxTipTextLength('tarih', 'admin_x'), 600 - '[ders:tarih|konu:admin_x] '.length);
assert.equal(C.tipDeckOf(encT, ['tarih']), 'tarih', 'konulu kart dersinin destesinde');
assert.deepEqual(K.parseTipCard(encT), { question: "Kaşgarlı Mahmut (Divan-ı Lügati't-Türk) Türk adını nasıl karşılamıştır?", answer: 'Olgunluk çağı' });
// SQL betiğinin ürettiği etiket uygulamada çözülüyor.
assert.equal(C.tipTopicOf('[ders:tarih|konu:islamiyet_oncesi_turk_tarihi] x'), 'islamiyet_oncesi_turk_tarihi');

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

/* 4b) Her girişte karıştırma: deste, ortak karışık sıraya göre dizilir */
assert.deepEqual(C.orderLike(['a', 'b', 'c'], ['c', 'x', 'a', 'b']), ['c', 'a', 'b'], 'sıra uygulanır, silinen düşer');
assert.deepEqual(C.orderLike(['a', 'b', 'yeni'], ['b', 'a']), ['b', 'a', 'yeni'], 'sonradan eklenen sona');
assert.deepEqual(C.orderLike(['a', 'a', 'b'], ['b', 'a']), ['b', 'a', 'a'], 'aynı metin korunur');
{
  const deck = [...Array(10).keys()];
  const first = new Map();
  for (let t = 0; t < 5000; t++) {
    const k = C.orderLike(deck, C.shuffleTips(deck))[0];
    first.set(k, (first.get(k) || 0) + 1);
  }
  assert.equal(first.size, 10, 'her kart ilk sırada çıkabilir');
}
const tipsScreen = readFileSync('screens/TipsScreen.tsx', 'utf8');

/* 4c) Konu seçici (halı): seçenekler ve süzme */
{
  const tp = [{ docId: 'ito', name: 'İslamiyet Öncesi' }, { docId: 'til', name: 'Türk-İslam' }, { docId: 'bos', name: 'Boş konu' }];
  const deck = ['[ders:tarih|konu:til] A?\nCevap: 1', '[ders:tarih|konu:ito] B?\nCevap: 2', '[ders:tarih|konu:til] C?\nCevap: 3',
    '[ders:tarih] D?\nCevap: 4', '[ders:tarih|konu:silindi] E?\nCevap: 5'];
  assert.deepEqual(C.buildTopicOptions(deck, tp), [
    { key: C.ALL_TOPICS, label: 'Tüm konular', count: 5 },
    { key: 'ito', label: 'İslamiyet Öncesi', count: 1 },
    { key: 'til', label: 'Türk-İslam', count: 2 },
    { key: C.NO_TOPIC_KEY, label: 'Konusu belirtilmemiş', count: 2 },
  ], 'konu sırası korunur, kartsız konu çıkmaz, silinmiş konu konusuza düşer');
  assert.deepEqual(C.filterTipsByTopic(deck, 'til', tp).map(C.tipText), ['A?\nCevap: 1', 'C?\nCevap: 3'], 'sıra korunur');
  assert.equal(C.filterTipsByTopic(deck, C.NO_TOPIC_KEY, tp).length, 2);
  assert.equal(C.filterTipsByTopic(deck, C.ALL_TOPICS, tp).length, 5);
  assert.equal(C.filterTipsByTopic(deck, 'yok', tp).length, 5, 'geçersiz seçim → hepsi');
}
assert.match(tipsScreen, /<TipTopicCarpet[\s\S]*?onChange=\{selectTopic\}/, 'ekranda konu halısı');
assert.match(tipsScreen, /filterTipsByTopic\(deckTips, activeTopic, deckTopics\)/, 'seçilen konunun kartları');
assert.match(tipsScreen, /TOPIC_STORAGE_KEY = '@kpss_tip_topic_v1'/, 'ders başına konu seçimi hatırlanır');
const carpet = readFileSync('components/TipTopicCarpet.tsx', 'utf8');
assert.match(carpet, /outputRange: \[0, visibleH\]/, 'halı yüksekliği 0 → içerik');
assert.match(carpet, /CARPET_MS_PER_PX = 3\.2/, 'halı sabit ve fark edilir hızla serilir (piksel başına süre)');
assert.match(carpet, /rowRevealRange\(pos\.y, pos\.h, visibleH\)/, 'konular ucun geçtiği sırayla tek tek belirir');
assert.match(carpet, /testID=\{`\$\{testID\}-roll`\}/, 'halının ucunda rulo');
assert.match(carpet, /onChange\(o\.key\);\s*setOpen\(false\);/, 'seçince toplanır');
assert.match(tipsScreen, /useFocusEffect\(\s*useCallback\(\(\) => \{\s*reshuffle\(\);\s*setCardIndex\(0\);/, 'ekrana her girişte yeniden karışır ve ilk karttan başlar');
assert.match(tipsScreen, /orderLike\(isMixed \? mixPool : decks\.find\(d => d\.key === activeDeck\)\?\.tips \?\? \[\], shuffleOrder\)/, 'ders desteleri de karışık sırada');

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
assert.match(admin, /admin\.addTips\(bulkLines\.map\(l => encodeTip\(bulkCourse, l, bulkTopic\)\)\)/, 'toplu ekleme ders + konuya bağlanır');
assert.match(admin, /encodeTip\(draftCourse, draft, draftTopic\)/, 'yeni/düzenlenen kart konuya bağlanır');
assert.match(admin, /'admin-tip-topic-picker'/, 'kart eklerken konu seçimi');
assert.match(admin, /'admin-tip-bulk-topic'/, 'toplu eklemede konu seçimi');
assert.match(admin, /disabled=\{!tipText\(draft\) \|\| !draftCourse \|\| draftNeedsTopic/, 'konusu olan derste konu zorunlu');
assert.match(admin, /testID="admin-tip-topic-filter"/, 'panelde konu süzgeci');
assert.match(admin, /'admin-tip-move-topic'/, 'konusuzları konuya taşıma');
assert.match(admin, /<TipTopicCarpet\s+key=\{`\$\{testID\}:\$\{courseId\}`\}[\s\S]*?placeholder="Konu seç"\s+required/, 'panelde kart eklerken konular halıdan seçilir');
assert.match(admin, /<TipTopicCarpet[\s\S]*?testID="admin-tip-topic-filter"[\s\S]*?onChange=\{setTopicFilter\}/, 'panel konu süzgeci de halı');
assert.match(admin, /const encoded = encodeTip\(draftCourse, draft, draftTopic\)/, 'kart halıdan seçilen konuya eklenir');
assert.match(screen, /topicLabel=\{topicLabelOf\(currentTip\)\}/, 'kartın üstünde konu');
assert.match(screen, /testID="tip-list-topic"/, 'listede konu');
assert.match(home, /testID="home-tip-topic"/, 'ana ekran kutusunda konu');
assert.match(readFileSync('components/TipFlashcard.tsx', 'utf8'), /testID="tip-topic"/, 'kart bileşeni konuyu yazar');
const sql = readFileSync('supabase/tips_set_topic.sql', 'utf8');
assert.match(sql, /'\[ders:tarih\|konu:' \|\| v_doc \|\| '\] '/, 'SQL uygulamanın etiket biçimini yazar');
assert.match(sql, /İslamiyet Öncesi Türk Tarihi/);
assert.match(admin, /admin\.setTipsCourse\(/, 'ders seçilmemişleri taşıma');
assert.match(admin, /admin\.swapTips\(index, filtered\[i - 1\]\.index\)/, 'ders içi sıralama');
assert.match(readFileSync('components/TipFlashcard.tsx', 'utf8'), /\{tipText\(tip\)\}/, 'düz kartta etiket görünmez');

console.log('✓ Hap bilgiler ders ders ayrı destede, kartta konu yazar; karışık deste; misafire her dersten 3 kart; panelde ders + konu yönetimi');
