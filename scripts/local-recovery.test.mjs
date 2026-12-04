// Kurtarma: buluttaki içerik silindiğinde panelin cihazdaki kopyasından geri yükleme planı.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

execFileSync('npx', ['esbuild', 'lib/localRecovery.ts', '--bundle', '--format=esm', '--platform=neutral', '--outfile=/tmp/localRecoveryBundle.mjs', '--log-level=error']);
const { buildRecoveryPlan, formatRecoverySummary } = await import(`/tmp/localRecoveryBundle.mjs?${Date.now()}`);

const COURSES = ['tarih', 'cografya', 'turkce', 'vatandaslik', 'guncel'];
const q = (id, topicDocId, topicName) => ({ id, question: `S${id}?`, options: ['a', 'b'], answer: 0, explanation: '', courseId: 'tarih', topicDocId, topicName });

const content = {
  topics: {
    tarih: [
      { docId: 'admin_a', id: 'admin_a', name: 'İslamiyet Öncesi Türk Tarihi', questionCount: 0 },
      { docId: 'admin_b', id: 'admin_b', name: 'Osmanlı Kuruluş', questionCount: 7 },
    ],
    cografya: [],
  },
  questions: {
    'tarih:admin_a': [q('1', 'admin_a'), q('2', 'admin_a'), q('3', 'admin_a')],
    // konu listesinde yok → soruların topicName'iyle eklenir
    'tarih:admin_c': [q('4', 'admin_c', 'İnkılap Tarihi')],
    'cografya:admin_d': [q('5', 'admin_d', 'İklim')],
    'cografya:admin_e': [],
  },
  tips: null,
};

const plan = buildRecoveryPlan(content, COURSES);
assert.equal(plan.courses.length, 2, 'boş dersler atlanır');
const tarih = plan.courses[0];
assert.equal(tarih.courseId, 'tarih');
assert.deepEqual(tarih.topics.map(t => t.topic.name), ['İslamiyet Öncesi Türk Tarihi', 'Osmanlı Kuruluş', 'İnkılap Tarihi']);
assert.deepEqual(tarih.topics.map(t => t.order), [0, 1, 2], 'sıra korunur');
assert.equal(tarih.topics[0].questions.length, 3);
assert.equal(tarih.topics[0].topic.questionCount, 3, 'soru sayısı listeden');
assert.equal(tarih.topics[1].questions, null, 'soru listesi olmayan konu: yalnız başlık');
assert.equal(tarih.questionCount, 4);
assert.equal(plan.courses[1].topics[0].topic.name, 'İklim');
assert.equal(plan.courses[1].topics.length, 1, 'boş soru listesi tek başına konu üretmez');
assert.equal(plan.topicCount, 4);
assert.equal(plan.questionCount, 5);
assert.deepEqual(plan.tips, []);
assert.equal(
  formatRecoverySummary(plan, id => ({ tarih: 'Tarih', cografya: 'Coğrafya' })[id]),
  'Tarih: 3 konu, 4 soru • Coğrafya: 1 konu, 1 soru'
);

const withTips = buildRecoveryPlan({ tips: ['[ders:tarih] A?\nCevap: B', '  '] }, COURSES);
assert.deepEqual(withTips.tips, ['[ders:tarih] A?\nCevap: B']);
assert.equal(formatRecoverySummary(withTips), '1 hap bilgi');
assert.equal(formatRecoverySummary(buildRecoveryPlan(null, COURSES)), 'Bu cihazda geri yüklenecek içerik kopyası yok.');
assert.equal(buildRecoveryPlan({ topics: { tarih: 'bozuk' }, questions: null }, COURSES).topicCount, 0, 'bozuk veri güvenli');

// Sözleşmeler
const ctx = readFileSync('lib/AdminContext.tsx', 'utf8');
assert.match(ctx, /await writeTopicDoc\(course\.courseId, t\.topic\.docId, t\.topic, t\.questions, t\.order\)/, 'soru listesi olan konu tam yazılır');
assert.match(ctx, /await writeTopicMeta\(course\.courseId, t\.topic\.docId, t\.topic, t\.order\)/, 'listesi olmayan konu: yalnız başlık');
assert.match(ctx, /if \(plan\.tips\.length\) \{\s*const res = await writeTipsDoc\(plan\.tips\)/, 'hap bilgi yalnız kopya varsa yazılır');
const settings = readFileSync('screens/AdminSettingsScreen.tsx', 'utf8');
assert.match(settings, /Cihazdaki kopyayı buluta yükle/);
assert.match(settings, /admin\.restoreLocalContentToCloud\(/);
assert.match(settings, /new Blob\(\[admin\.exportJson\(\)\]/, 'yedek tam dosya olarak iner (kırpılmaz)');

console.log('✓ Kurtarma: cihazdaki konu/soru kopyasından buluta geri yükleme planı ve panel düğmesi');
