// Test soruları her girişte karışır: Fisher–Yates (tarafsız) ve aynı teste
// tekrar girildiğinde sıra bir öncekiyle / kaynak sırayla aynı gelmez.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

execFileSync('npx', ['esbuild', 'lib/textUtils.ts', '--bundle', '--format=esm', '--platform=neutral', '--outfile=/tmp/shuffleBundle.mjs', '--log-level=error']);
const { shuffleArray, shuffleQuestionOrder, prepareQuizQuestions } = await import(`/tmp/shuffleBundle.mjs?${Date.now()}`);

const mk = (n, topic = 't1') =>
  Array.from({ length: n }, (_, i) => ({
    id: `${topic}::q${i + 1}`,
    question: `Soru ${i + 1}`,
    options: ['A', 'B', 'C', 'D'],
    answer: i % 4,
    explanation: '',
    courseId: 'tarih',
    topicDocId: topic,
  }));
const sig = list => list.map(q => q.id).join('|');

/* 1) shuffleArray tarafsız: 20 elemanda ilk eleman her konuma ~%5 düşer. */
{
  const N = 20;
  const T = 40000;
  const pos = new Array(N).fill(0);
  for (let t = 0; t < T; t++) pos[shuffleArray([...Array(N).keys()]).indexOf(0)]++;
  for (const c of pos) assert.ok(Math.abs(c / T - 1 / N) < 0.012, `konum dağılımı tarafsız (${(c / T * 100).toFixed(1)}%)`);
  const src = [1, 2, 3];
  shuffleArray(src);
  assert.deepEqual(src, [1, 2, 3], 'kaynak dizi değiştirilmez');
}

/* 2) Aynı teste art arda girişlerde sıra bir öncekiyle ve kaynakla aynı değil. */
for (const n of [2, 3, 5, 20]) {
  const qs = mk(n, `n${n}`);
  let prev = null;
  const seen = new Set();
  for (let i = 0; i < 30; i++) {
    const out = shuffleQuestionOrder(qs);
    assert.equal(out.length, n);
    assert.deepEqual([...out].map(q => q.id).sort(), qs.map(q => q.id).sort(), 'aynı sorular, eksik/fazla yok');
    const s = sig(out);
    if (i === 0) assert.notEqual(s, sig(qs), `n=${n}: ilk girişte kaynak sırayla aynı gelmez`);
    assert.notEqual(s, prev, `n=${n}: bir önceki girişle aynı sıra gelmez`);
    prev = s;
    seen.add(s);
  }
  // 5 soruda 120 olası sıra: 30 girişte beklenen ~26,6 farklı sıra; 20 eşiği şansa bağlı kalmaz.
  if (n >= 5) assert.ok(seen.size >= 20, `n=${n}: girişler çeşitli (${seen.size}/30 farklı)`);
}

/* 3) prepareQuizQuestions varsayılan olarak karıştırır; cevap anahtarı korunur. */
{
  const qs = mk(20, 'prep');
  const a = prepareQuizQuestions(qs, true, true);
  const b = prepareQuizQuestions(qs, true, true);
  assert.notEqual(sig(a), sig(b), 'iki giriş farklı sırada');
  for (const q of a) {
    const orig = qs.find(o => o.id === q.id);
    assert.equal(q.options[q.answer], orig.options[orig.answer], 'şıklar karışsa da doğru cevap aynı metin');
  }
  const fixed = prepareQuizQuestions(qs, false, false);
  assert.equal(sig(fixed), sig(qs), 'karıştırma kapalıysa sıra korunur');
}

/* 4) Test giriş noktaları soru sırasını her zaman karıştırır (cihaz ayarına bağlı değil). */
for (const file of ['screens/CourseTopicsScreen.tsx', 'screens/HomeScreen.tsx']) {
  const src = readFileSync(file, 'utf8');
  assert.ok(!src.includes('quizDefaults.shuffleQuestions'), `${file}: sıra karıştırma ayara bağlı değil`);
}
for (const file of ['lib/kpssApi.ts', 'components/TopicTestSheet.tsx', 'lib/AdminContext.tsx', 'lib/textUtils.ts']) {
  const src = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.sort\(\(\) => Math\.random\(\) - 0\.5\)/.test(src), `${file}: taraflı sort-random kalmadı`);
}

console.log('✓ Test soruları her girişte tarafsız karışır; tekrar girişte sıra öncekiyle aynı gelmez');
