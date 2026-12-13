import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { citext, pgcrypto } });
const founder = '44444444-4444-4444-8444-444444444444';
const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const emailA = 'a-preferences@example.com';
const emailB = 'b-preferences@example.com';
const claims = (id, email) => db.query(
  "select set_config('request.jwt.claims',$1,false)",
  [JSON.stringify(id ? { sub: id, email } : {})]
);
const settingsA = {
  dailyGoal: 45,
  examPresetId: 'lisans_2027',
  examMode: 'custom',
  customExamName: 'A Kullanıcısının Sınavı',
  customExamDate: '2027-08-15',
  autoClearMistakes: true,
};
const settingsB = {
  dailyGoal: 140,
  examPresetId: 'ags_2027',
  examMode: 'custom',
  customExamName: 'B Kullanıcısının ÖABT Sınavı',
  customExamDate: '2028-02-29',
  autoClearMistakes: false,
};

try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims',true)::jsonb->>'sub','')::uuid $$;
    grant usage on schema auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;`);
  await claims();
  await db.exec(`insert into auth.users values ('${founder}','gokhntekin@gmail.com',now(),'{}');`);
  for (const file of readdirSync('supabase/migrations').sort()) {
    await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'));
  }
  await db.exec(`insert into auth.users values
    ('${userA}','${emailA}',now(),'{}'),
    ('${userB}','${emailB}',now(),'{}');`);
  await claims(founder, 'gokhntekin@gmail.com');
  await db.exec(`set role authenticated;
    update public.members set status='active' where email in ('${emailA}','${emailB}');
    reset role;`);

  // Seed B's row as the database owner, then verify A cannot see or touch it.
  await claims();
  await db.query(
    'insert into public.user_data("userId",kind,payload) values ($1,\'settings\',$2)',
    [userB, JSON.stringify(settingsB)]
  );
  await claims(userA, emailA);
  await db.exec('set role authenticated');
  assert.equal(
    (await db.query('select payload from public.user_data where kind=\'settings\'')).rows.length,
    0,
    'RLS hides B settings from A'
  );
  await db.query(
    `insert into public.user_data("userId",kind,payload) values ($1,'settings',$2)
     on conflict ("userId",kind) do update set payload=excluded.payload`,
    [userA, JSON.stringify(settingsA)]
  );
  assert.deepEqual(
    (await db.query('select payload from public.user_data where kind=\'settings\'')).rows.map(r => r.payload),
    [settingsA],
    'A reads exactly its own settings row'
  );
  await assert.rejects(
    db.query('insert into public.user_data("userId",kind,payload) values ($1,\'settings\',$2)', [userB, JSON.stringify(settingsA)]),
    /row-level security|permission denied/,
    'A cannot insert a settings row owned by B'
  );
  assert.equal(
    (await db.query('update public.user_data set payload=$1 where "userId"=$2 and kind=\'settings\' returning *', [JSON.stringify(settingsA), userB])).rows.length,
    0,
    'A cannot update B settings'
  );
  assert.equal(
    (await db.query('delete from public.user_data where "userId"=$1 and kind=\'settings\' returning *', [userB])).rows.length,
    0,
    'A cannot delete B settings'
  );

  await db.exec('reset role');
  await claims(userB, emailB);
  await db.exec('set role authenticated');
  const ownB = (await db.query('select payload from public.user_data where kind=\'settings\'')).rows;
  assert.deepEqual(ownB.map(r => r.payload), [settingsB], 'B still sees its own independent values');
  await db.query(
    `insert into public.user_data("userId",kind,payload) values ($1,'settings',$2)
     on conflict ("userId",kind) do update set payload=excluded.payload`,
    [userB, JSON.stringify({ ...settingsB, dailyGoal: 160 })]
  );

  await db.exec('reset role');
  await claims();
  const all = (await db.query('select "userId",payload from public.user_data where kind=\'settings\' order by "userId"')).rows;
  assert.equal(all.length, 2, 'one settings row per Auth UID');
  assert.equal(all.find(r => r.userId === userA).payload.dailyGoal, 45);
  assert.equal(all.find(r => r.userId === userB).payload.dailyGoal, 160);
  assert.equal(all.find(r => r.userId === userA).payload.customExamName, 'A Kullanıcısının Sınavı');
  assert.equal(all.find(r => r.userId === userB).payload.customExamName, 'B Kullanıcısının ÖABT Sınavı');

  await db.exec('set role anon');
  await assert.rejects(
    db.query('select payload from public.user_data where kind=\'settings\''),
    /permission denied/,
    'guests cannot read member preferences'
  );
  console.log('✓ Personal settings PostgreSQL RLS: isolated userId/settings rows, private read, self-only upsert/update/delete');
} finally {
  await db.close();
}
