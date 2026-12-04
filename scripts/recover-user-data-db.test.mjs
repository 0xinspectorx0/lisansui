// Kurtarma SQL'i: wipe sonrası user_data'dan konu/soru/hap bilgi geri oluşturma (PGlite).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
const db = new PGlite({ extensions: { citext, pgcrypto } });
const F = '44444444-4444-4444-8444-444444444444';
const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222';
await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
 grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;`);
await db.exec(`insert into auth.users values ('${F}','gokhntekin@gmail.com',now(),'{}')`);
for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync('supabase/migrations/' + f, 'utf8'));

// İçerik + kullanıcı verisi, sonra wipe
await db.exec(`insert into public.courses(id,title) values ('tarih','Tarih'),('cografya','Coğrafya') on conflict do nothing`);
const q = (id, doc, name, extra = {}) => ({ id, question: `Soru ${id}?`, options: ['A', 'B', 'C', 'D'], answer: 1, explanation: `Açıklama ${id}`, courseId: doc.startsWith('c') ? 'cografya' : 'tarih', topicDocId: doc, topicName: name, savedAt: '2026-11-01', ...extra });
const fav1 = [q('q1', 'admin_a', 'İslamiyet Öncesi'), q('q2', 'admin_a', 'İslamiyet Öncesi'), q('q9', 'c_iklim', 'İklim')];
const mis2 = [q('q1', 'admin_a', 'İslamiyet Öncesi', { wrongCount: 3 }), q('q3', 'admin_b', 'Osmanlı'),
  q('bad1', 'admin_b', 'Osmanlı', { options: ['tek'] }), q('bad2', 'admin_b', 'Osmanlı', { answer: 9 }),
  q('bad3', 'x_yok', 'Yok', { courseId: 'olmayan' })];
await db.query(`insert into public.user_data("userId",kind,payload) values
  ($1,'favorites',$3), ($2,'mistakes',$4), ($1,'learnedTips',$5), ($2,'savedTips',$6), ($1,'streak','{"n":3}')`,
  [U1, U2, JSON.stringify(fav1), JSON.stringify(mis2),
   JSON.stringify({ 'Kök Türk yazıtları nerededir?\nCevap: Orhun': true, 'İlk Türk devleti?\nCevap: Asya Hun': true }),
   JSON.stringify({ 'İlk Türk devleti?\nCevap: Asya Hun': true, ' ': true })]);
await db.exec(`update public.membership_policy set "contentLock" = true where id = 1`);
await db.exec(readFileSync('supabase/wipe_content.sql', 'utf8'));
assert.equal((await db.query('select count(*)::int n from public.topics')).rows[0].n, 0);

const sql = readFileSync('supabase/recover_from_user_data.sql', 'utf8');
const preview = (await db.exec(sql))[0].rows[0];
assert.deepEqual({ ...preview }, { kurtarilabilir_soru: 7, kurtarilabilir_konu: 4, kurtarilabilir_hap_bilgi: 2 }, 'önizleme ham sayıları gösterir');

const topics = (await db.query(`select "courseId","docId",name,"questionCount" from public.topics order by "courseId","docId"`)).rows;
assert.deepEqual(topics, [
  { courseId: 'cografya', docId: 'c_iklim', name: 'İklim', questionCount: 1 },
  { courseId: 'tarih', docId: 'admin_a', name: 'İslamiyet Öncesi', questionCount: 2 },
  { courseId: 'tarih', docId: 'admin_b', name: 'Osmanlı', questionCount: 1 },
], 'konular geri geldi; dersi olmayan ve geçersiz sorular atlandı');
const qs = (await db.query(`select id,"docId",question,options,answer,explanation from public.questions order by id`)).rows;
assert.deepEqual(qs.map(r => r.id), ['q1', 'q2', 'q3', 'q9']);
assert.deepEqual(qs[0], { id: 'q1', docId: 'admin_a', question: 'Soru q1?', options: ['A', 'B', 'C', 'D'], answer: 1, explanation: 'Açıklama q1' });
const tips = (await db.query(`select body from public.tips order by ord`)).rows.map(r => r.body);
assert.deepEqual([...tips].sort(), ['[ders:tarih] İlk Türk devleti?\nCevap: Asya Hun', '[ders:tarih] Kök Türk yazıtları nerededir?\nCevap: Orhun'].sort());
assert.equal((await db.query(`select "contentLock" from public.membership_policy where id=1`)).rows[0].contentLock, true, 'kilit geri açıldı');
assert.equal((await db.query(`select count(*)::int n from public.user_data`)).rows[0].n, 5, 'kullanıcı verisi korunur');

// İkinci çalıştırma: hiçbir şey çoğalmaz
await db.exec(sql);
assert.equal((await db.query('select count(*)::int n from public.questions')).rows[0].n, 4);
assert.equal((await db.query('select count(*)::int n from public.topics')).rows[0].n, 3);
assert.equal((await db.query('select count(*)::int n from public.tips')).rows[0].n, 2);

// tips_set_topic.sql ardından çalışır
await db.exec(readFileSync('supabase/tips_set_topic.sql', 'utf8'));
const tagged = (await db.query(`select body from public.tips order by ord`)).rows.map(r => r.body);
assert.ok(tagged.every(b => b.startsWith('[ders:tarih|konu:')), 'konu etiketi eklenebilir');

console.log('✓ recover_from_user_data.sql: favori/yanlış sorulardan konu+soru, işaretlerden hap bilgi; tekrar güvenli');
