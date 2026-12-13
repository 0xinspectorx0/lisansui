import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { citext, pgcrypto } });
const founder = '44444444-4444-4444-8444-444444444444';
const user = '11111111-1111-4111-8111-111111111111';
const claims = id =>
  db.query("select set_config('request.jwt.claims',$1,false)", [
    JSON.stringify(id ? { sub: id } : {}),
  ]);
// PGlite decodes Postgres DATE to Date; PostgREST serializes it as yyyy-mm-dd.
const isoDate = row => {
  const value = row?.exam_date_override;
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
};

try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims',true)::jsonb->>'sub','')::uuid $$;
    grant usage on schema auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;`);
  await claims();
  await db.exec(
    `insert into auth.users values ('${founder}','gokhntekin@gmail.com',now(),'{}');`
  );
  for (const file of readdirSync('supabase/migrations').sort()) {
    await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'));
  }
  await db.exec(
    `insert into auth.users values ('${user}','learner@example.com',now(),'{}');`
  );

  await db.exec('set role anon');
  assert.deepEqual(
    (await db.query('select exam_date_override from public.app_settings where id=1')).rows,
    [{ exam_date_override: null }],
    'guests can read the initial no-override state'
  );
  await assert.rejects(
    db.query("update public.app_settings set exam_date_override='2027-07-18' where id=1"),
    /permission denied/
  );

  await db.exec('reset role');
  await claims(user);
  await db.exec('set role authenticated');
  assert.equal(
    (await db.query("update public.app_settings set exam_date_override='2027-07-18' where id=1 returning *")).rows.length,
    0,
    'authenticated non-admin is blocked by RLS'
  );
  await assert.rejects(
    db.query('insert into public.app_settings (id) values (2)'),
    /permission denied/
  );
  await assert.rejects(
    db.query('delete from public.app_settings where id=1'),
    /permission denied/
  );

  await db.exec('reset role');
  await claims(founder);
  await db.exec('set role authenticated');
  assert.equal(
    isoDate((await db.query("update public.app_settings set exam_date_override='2028-02-29' where id=1 returning exam_date_override")).rows[0]),
    '2028-02-29',
    'verified admin writes a valid calendar date'
  );
  await assert.rejects(
    db.query("update public.app_settings set exam_date_override='2027-02-30' where id=1"),
    /invalid input syntax|date\/time field value out of range/i,
    'PostgreSQL date type rejects impossible dates'
  );
  await assert.rejects(
    db.query('update public.app_settings set id=2 where id=1'),
    /permission denied/,
    'singleton id is not writable'
  );

  await db.exec('reset role');
  await claims();
  await db.exec('set role anon');
  assert.equal(
    isoDate((await db.query('select exam_date_override from public.app_settings where id=1')).rows[0]),
    '2028-02-29',
    'other devices read the admin date without membership'
  );

  await db.exec('reset role');
  await claims(founder);
  await db.exec('set role authenticated');
  await db.query('update public.app_settings set exam_date_override=null where id=1');
  await db.exec('reset role');
  await claims();
  await db.exec('set role anon');
  assert.equal(
    (await db.query('select exam_date_override from public.app_settings where id=1')).rows[0].exam_date_override,
    null,
    'clearing the override propagates as NULL, restoring user presets'
  );

  const migration = readFileSync('supabase/migrations/0016_global_exam_date.sql', 'utf8');
  assert.match(migration, /alter publication supabase_realtime add table public\.app_settings/);
  console.log('✓ Global exam date: guest read, admin-only date updates, NULL reset, calendar validation and singleton RLS');
} finally {
  await db.close();
}
