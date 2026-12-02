// Hatalı soru bildirimi → soruyu bulma ve kimlik kararlılığı.
// (1) Bulut yazması soru kimliğine öneki TEKRAR eklemez (konu::konu::… kayması yok).
// (2) Yönetici ekranı bildirilen soruyu eski önekli kimlikle, taşınmışsa başka
//     konuda, son çare metinle bulur — "Düzenle" düğmesi bu yüzden pasif kalmaz.
import assert from 'node:assert/strict';
import path from 'node:path';
import * as esbuild from 'esbuild';

const REPO = path.resolve(import.meta.dirname, '..');
const stub = {
  name: 'stub',
  setup(b) {
    // Ağ/RN modülleri yerine hafif sahteler: test yalnız saf mantığı sınar.
    const mocks = {
      './authClient': 'export const currentAccessToken = async () => null;',
      './sbGateway': 'export const restFetch = async () => ({ ok: false, status: 0 });',
      './supabaseConfig': 'export const collectionPath = n => n;',
      './cloudApi':
        'export const str = v => ({ stringValue: String(v) }); export const int = v => ({ integerValue: String(v) });' +
        ' export const arr = values => ({ arrayValue: { values } }); export const fbMap = fields => ({ mapValue: { fields } });',
    };
    b.onResolve({ filter: /.*/ }, a => (Object.hasOwn(mocks, a.path) ? { path: a.path, namespace: 'stub' } : null));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: mocks[a.path], loader: 'js' }));
  },
};
const bundle = async (entry, out) => {
  await esbuild.build({
    entryPoints: [path.join(REPO, entry)],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: out,
    logLevel: 'error',
    plugins: [stub],
  });
  return import(`${out}?${Date.now()}`);
};

const qr = await bundle('lib/questionReports.ts', '/tmp/questionReportsBundle.mjs');
const doc = await bundle('lib/contentDoc.ts', '/tmp/contentDocBundle.mjs');

/* ------------------------------------------- (1) kimlik eşgüçlülüğü */
const { storedQuestionId, questionFields } = doc;
assert.equal(storedQuestionId('t1', 0, 'abc'), 't1::abc');
assert.equal(storedQuestionId('t1', 0, 't1::abc'), 't1::abc', 'önek ikinci kez eklenmez');
assert.equal(storedQuestionId('t1', 0, 't1::t1::abc'), 't1::t1::abc', 'eski kayıtların kimliği değişmez');
assert.equal(storedQuestionId('t1', 3, undefined), 't1::3');
assert.equal(storedQuestionId('t2', 0, 't1::abc'), 't2::t1::abc', 'taşınan soru yeni konuda bir kez öneklenir');
// Okunan kimlikle tekrar tekrar yazmak sabit kalır.
let id = 't1_admin_x_0';
const seen = new Set();
for (let i = 0; i < 5; i++) {
  const f = questionFields('t1', 0, { id, question: 'S', options: ['a', 'b'], answer: 0 });
  id = f.mapValue.fields.id.stringValue;
  seen.add(id);
}
assert.deepEqual([...seen], ['t1::t1_admin_x_0'], 'art arda yazmalar aynı kimliği üretir');

/* ------------------------------------------- (2) soruyu bulma */
const { findReportedQuestion, canonicalQuestionId } = qr;
assert.equal(canonicalQuestionId('t1::t1::x'), 'x');
assert.equal(canonicalQuestionId('x'), 'x');

const q = (id, question) => ({ id, question, options: ['a', 'b'], answer: 0, explanation: '', courseId: 'tarih' });
const pools = [
  { courseId: 'tarih', docId: 't1', topicName: 'Osmanlı', questions: [q('t1::t1::bulk_a', 'Bucaş hangi padişah?'), q('t1::3', 'Üçüncü soru')] },
  { courseId: 'tarih', docId: 't2', topicName: 'İnkılap', questions: [q('t2::t1::moved_b', 'Taşınan soru metni'), q('t2::3', 'Başka üçüncü')] },
];
const find = (questionId, topicDocId, questionText = '') =>
  findReportedQuestion(pools, { questionId, topicDocId, questionText });

assert.equal(find('t1::t1::bulk_a', 't1')?.how, 'exact');
// Kullanıcı soruyu `t1::bulk_a` iken bildirdi; sonra konu yeniden yazıldı (eski hata) → bulunur.
let m = find('t1::bulk_a', 't1');
assert.equal(m?.how, 'canonical');
assert.equal(m?.question.id, 't1::t1::bulk_a', 'yöneticinin gerçek kimliği döner (kayıt bununla yapılır)');
// Yöneticinin yerel listesinde öneksiz kimlik (aynı oturumda toplu eklenmiş).
assert.equal(
  findReportedQuestion([{ courseId: 'tarih', docId: 't1', questions: [q('bulk_a', 'Bucaş hangi padişah?')] }], {
    questionId: 't1::bulk_a',
    topicDocId: 't1',
    questionText: '',
  })?.question.id,
  'bulk_a'
);
// Taşınmış soru: başka konuda bulunur.
m = find('t1::moved_b', 't1');
assert.equal(m?.how, 'moved');
assert.equal(m?.docId, 't2');
// Çıplak sıra numarası başka konudaki aynı numarayla karıştırılmaz.
assert.equal(find('t9::3', 't9'), null);
// Kimlik tamamen farklı ama metin aynı → metinle bulunur.
m = find('zzz', 't1', '  bucaş   HANGİ padişah? ');
assert.equal(m?.how, 'text');
assert.equal(m?.question.id, 't1::t1::bulk_a');
// Hiçbiri yoksa null.
assert.equal(find('yok', 't1', 'olmayan metin'), null);

console.log('✓ Hatalı soru: kimlik öneki eşgüçlü; bildirilen soru eski/taşınmış kimlikle ve metinle bulunur');
