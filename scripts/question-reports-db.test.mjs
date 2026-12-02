import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
const db = new PGlite({ extensions: { citext, pgcrypto } });
const U='11111111-1111-4111-8111-111111111111', A='22222222-2222-4222-8222-222222222222', F='44444444-4444-4444-8444-444444444444';
const claims = async (id, email) => db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(id ? { sub: id, email } : {})]);
await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
 grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;`);
await claims();
await db.exec(`insert into auth.users values ('${F}','gokhntekin@gmail.com',now(),'{}')`);
for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync('supabase/migrations/' + f, 'utf8'));
await db.exec(readFileSync('supabase/migrations/0011_question_reports.sql', 'utf8')); // idempotent
await db.exec(`insert into auth.users values ('${U}','ogrenci@example.com',now(),'{"display_name":"Ayşe Öğrenci"}')`);
await db.exec("insert into public.admins(email) values ('admin@example.com')");
const rep = (r='answer', m='Cevap B olmalı') => db.query("select public.kpss_report_question('q1','tarih','t1','Konu 1','Soru metni?',$1,$2) as r", [r, m]);
// anon cannot
await db.exec('set role anon');
await assert.rejects(rep(), /permission denied/); await db.exec('reset role');
// signed in user
await claims(U, 'ogrenci@example.com'); await db.exec('set role authenticated');
const r1 = (await rep()).rows[0].r; assert.equal(r1.status, 200);
await rep('options', 'güncellendi');
await assert.rejects(db.exec(`insert into public.question_reports("questionId","courseId","reason","reporterUserId") values ('x','tarih','other','${U}')`), /permission denied/);
assert.equal((await db.query('select count(*)::int n from public.question_reports')).rows[0].n, 0, 'user cannot read reports (RLS)');
await db.exec('reset role');
const rows = (await db.query('select "reason","message","reporterEmail","reporterName","status" from public.question_reports')).rows;
assert.deepEqual(rows, [{ reason:'options', message:'güncellendi', reporterEmail:'ogrenci@example.com', reporterName:'Ayşe Öğrenci', status:'open' }], 'one open report per user/question, identity from session');
// admin
await claims(A, 'admin@example.com'); await db.exec('set role authenticated');
assert.equal((await db.query('select count(*)::int n from public.question_reports')).rows[0].n, 1, 'admin reads');
await db.exec(`update public.question_reports set status='resolved', "resolvedAt"=now(), "resolvedBy"='admin@example.com'`);
await db.exec('reset role');
// after resolve, user can report again → new row
await claims(U, 'ogrenci@example.com'); await db.exec('set role authenticated'); await rep(); await db.exec('reset role');
assert.equal((await db.query('select count(*)::int n from public.question_reports')).rows[0].n, 2);
// rate limit
await claims(U, 'ogrenci@example.com'); await db.exec('set role authenticated');
for (let i = 0; i < 28; i++) await db.query("select public.kpss_report_question($1,'tarih','t1','K','S','other','')", ['qq' + i]);
await assert.rejects(db.query("select public.kpss_report_question('zz','tarih','t1','K','S','other','')"), /rate_limited/);
await db.exec('reset role');
// admin delete
await claims(A, 'admin@example.com'); await db.exec('set role authenticated');
await db.exec(`delete from public.question_reports where "questionId" like 'qq%'`);
assert.equal((await db.query('select count(*)::int n from public.question_reports')).rows[0].n, 2);
console.log('✓ question_reports: RPC-only insert, session identity, admin-only read/update/delete, dedupe, rate limit');
