import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { citext, pgcrypto } });
const uid = '11111111-1111-4111-8111-111111111111';
const other = '33333333-3333-4333-8333-333333333333';
const founder = '44444444-4444-4444-8444-444444444444';
const claims = async (id, email) => db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(id ? { sub: id, email } : {})]);
try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
    grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;`);
  await claims();
  await db.exec(`insert into auth.users values ('${founder}','gokhntekin@gmail.com',now(),'{}')`);
  for (const f of readdirSync('supabase/migrations').sort().filter(f => f < '0012')) await db.exec(readFileSync('supabase/migrations/' + f, 'utf8'));
  await db.exec(`insert into auth.users values ('${uid}','learner@example.com',now(),'{}'), ('${other}','other@example.com',now(),'{}')`);
  await claims(founder, 'gokhntekin@gmail.com');
  await db.exec(`set role authenticated; update public.members set status='active' where email in ('learner@example.com','other@example.com'); reset role;`);
  await claims(uid, 'learner@example.com'); await db.exec('set role authenticated');
  await db.exec(`insert into public.user_tests ("key","memberEmail","userId","courseId","correct","wrong","blank","total","net") values ('t1','learner@example.com','${uid}','tarih',13,5,2,20,11.75)`);
  // The old document UPSERT fires the signup guard before the conflict UPDATE.
  await assert.rejects(db.query("select public.kpss_write_doc('memberships/learner@example.com', $1::jsonb, 'merge')", [JSON.stringify({testsCompleted:1, questionsSolved:18, netSum:11.75, courseUsage:{tarih:1}})]), /new members stay pending|counters start at zero/);
  await db.exec('reset role');
  // A partially retained history must never lower existing counters or invent net.
  await claims(founder, 'gokhntekin@gmail.com');
  await db.exec(`set role authenticated; update public.members set "testsCompleted"=5, "questionsSolved"=80, "netSum"=23.5, "courseUsage"='{"tarih":5}' where email='other@example.com'; reset role;`);
  await claims(other, 'other@example.com'); await db.exec('set role authenticated');
  await db.exec(`insert into public.user_tests ("key","memberEmail","userId","courseId","correct","wrong","blank","total","net") values ('t1','other@example.com','${other}','tarih',13,5,2,20,11.75)`);
  await db.exec('reset role'); await claims();
  await db.exec(readFileSync('supabase/migrations/0012_member_test_stats.sql', 'utf8'));
  let m = (await db.query(`select "testsCompleted", "questionsSolved", "netSum"::float8 as net, "courseUsage" from public.members where email='learner@example.com'`)).rows[0];
  assert.deepEqual(m, { testsCompleted: 1, questionsSolved: 18, net: 11.75, courseUsage: { tarih: 1 } });
  const untouched = (await db.query(`select "testsCompleted", "questionsSolved", "netSum"::float8 as net, "courseUsage" from public.members where email='other@example.com'`)).rows[0];
  assert.deepEqual(untouched, { testsCompleted: 5, questionsSolved: 80, net: 23.5, courseUsage: { tarih: 5 } });
  await db.exec('set role anon');
  await assert.rejects(db.query("select public.kpss_record_test_stats('11111111-1111-4111-8111-111111111111', 'tarih', 1, 0, true)"), /permission denied/);
  await db.exec('reset role'); await claims(uid, 'learner@example.com'); await db.exec('set role authenticated');
  const save = (course, correct, wrong, usage) => db.query('select public.kpss_record_test_stats($1,$2,$3,$4,$5) as stats', [uid, course, correct, wrong, usage]);
  let saved = (await save('tarih', 13, 5, true)).rows[0].stats;
  assert.deepEqual(saved, { testsCompleted: 2, questionsSolved: 36, netSum: 23.5, courseUsage: { tarih: 2 } });
  saved = (await save('genel', 0, 1, false)).rows[0].stats;
  assert.deepEqual(saved, { testsCompleted: 3, questionsSolved: 37, netSum: 23.25, courseUsage: { tarih: 2 } });
  await assert.rejects(db.query("select public.kpss_record_test_stats($1,'tarih',1,0,true)", [other]), /authentication required/);
  await assert.rejects(save('other', 1, 0, true), /invalid test statistics/);
  await assert.rejects(save('tarih', -1, 0, true), /invalid test statistics/);
  assert.equal((await db.query("select count(*)::int as n from public.members where email='other@example.com'")).rows[0].n, 0, 'RLS hides another member');
  await db.exec('reset role'); await claims(founder, 'gokhntekin@gmail.com'); await db.exec('set role authenticated');
  m = (await db.query(`select "testsCompleted", "questionsSolved", "netSum"::float8 as net from public.members where email='learner@example.com'`)).rows[0];
  assert.deepEqual(m, { testsCompleted: 3, questionsSolved: 37, net: 23.25 }, 'admin sees same persisted counters');
  await db.exec("update public.members set status='suspended' where email='learner@example.com'");
  await claims(uid, 'learner@example.com');
  await assert.rejects(save('tarih', 1, 0, true), /active member not found/);
  console.log('✓ Member stats: real PostgreSQL insert-guard regression, backfill, precise net, practice, RLS and admin visibility');
} finally { await db.close(); }
