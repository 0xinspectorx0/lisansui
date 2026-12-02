-- Hatalı soru bildirimleri.
-- Kullanıcı test ekranındaki ⚠ düğmesiyle bildirir; yönetici panelinde
-- “Hatalı Sorular” bölümünde ders → konu kırılımında listelenir.
--
-- Güvenlik:
--   • INSERT yalnız `kpss_report_question` RPC'si üzerinden (SECURITY DEFINER).
--     Gönderen kimliği (userId, e-posta, ad) OTURUMDAN alınır — istemci başkası
--     adına bildirim gönderemez. Tabloya doğrudan INSERT izni yok.
--   • SELECT / UPDATE / DELETE yalnız yönetici (RLS: kpss_is_admin()).
--   • Aynı kullanıcı aynı soru için tek AÇIK bildirim tutar (tekrar gönderirse
--     güncellenir); 24 saatte en fazla 30 bildirim.
-- Yeniden çalıştırılabilir (idempotent).

create table if not exists public.question_reports (
  "id"             uuid primary key default gen_random_uuid(),
  "questionId"     text not null check (char_length("questionId") between 1 and 200),
  "courseId"       text not null check (char_length("courseId") between 1 and 60),
  "topicDocId"     text not null default '' check (char_length("topicDocId") <= 200),
  "topicName"      text not null default '' check (char_length("topicName") <= 200),
  "questionText"   text not null default '' check (char_length("questionText") <= 2000),
  "reason"         text not null check ("reason" in ('answer', 'question', 'options', 'explanation', 'other')),
  "message"        text not null default '' check (char_length("message") <= 500),
  "reporterUserId" uuid not null,
  "reporterEmail"  text not null default '',
  "reporterName"   text not null default '',
  "status"         text not null default 'open' check ("status" in ('open', 'resolved')),
  "createdAt"      timestamptz not null default now(),
  "resolvedAt"     timestamptz,
  "resolvedBy"     text
);
create index if not exists question_reports_status_idx on public.question_reports ("status", "createdAt" desc);
create index if not exists question_reports_topic_idx on public.question_reports ("courseId", "topicDocId");
create unique index if not exists question_reports_open_once
  on public.question_reports ("reporterUserId", "questionId") where "status" = 'open';

alter table public.question_reports enable row level security;

drop policy if exists question_reports_admin_select on public.question_reports;
create policy question_reports_admin_select on public.question_reports for select
  using (kpss_is_admin());
drop policy if exists question_reports_admin_update on public.question_reports;
create policy question_reports_admin_update on public.question_reports for update
  using (kpss_is_admin()) with check (kpss_is_admin());
drop policy if exists question_reports_admin_delete on public.question_reports;
create policy question_reports_admin_delete on public.question_reports for delete
  using (kpss_is_admin());

revoke all on public.question_reports from anon, authenticated;
grant select, update, delete on public.question_reports to authenticated;

/**
 * Bildirim gönder. Kimlik oturumdan; ad `members.displayName`'den.
 * Dönüş: {status:200, id} — oturum yoksa 42501, sınır aşılırsa P0001 'rate_limited'.
 */
create or replace function public.kpss_report_question(
  p_question_id   text,
  p_course_id     text,
  p_topic_doc_id  text,
  p_topic_name    text,
  p_question_text text,
  p_reason        text,
  p_message       text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text := kpss_session_email();
  v_name  text := '';
  v_id    uuid;
begin
  if v_uid is null then
    raise exception 'sign in required to report a question' using errcode = '42501';
  end if;
  if coalesce(trim(p_question_id), '') = '' or coalesce(trim(p_course_id), '') = '' then
    raise exception 'question and course are required' using errcode = '22023';
  end if;
  if (select count(*) from public.question_reports r
        where r."reporterUserId" = v_uid and r."createdAt" > now() - interval '24 hours') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  select coalesce(m."displayName", '') into v_name
    from public.members m
   where m."authUid" = v_uid::text or (v_email <> '' and m."emailNormalized" = v_email)
   order by (m."authUid" = v_uid::text) desc
   limit 1;

  insert into public.question_reports (
    "questionId", "courseId", "topicDocId", "topicName", "questionText",
    "reason", "message", "reporterUserId", "reporterEmail", "reporterName"
  ) values (
    left(trim(p_question_id), 200),
    left(trim(p_course_id), 60),
    left(coalesce(trim(p_topic_doc_id), ''), 200),
    left(coalesce(trim(p_topic_name), ''), 200),
    left(coalesce(p_question_text, ''), 2000),
    case when p_reason in ('answer', 'question', 'options', 'explanation', 'other') then p_reason else 'other' end,
    left(coalesce(trim(p_message), ''), 500),
    v_uid,
    v_email,
    left(coalesce(v_name, ''), 80)
  )
  on conflict ("reporterUserId", "questionId") where "status" = 'open'
  do update set
    "reason"       = excluded."reason",
    "message"      = excluded."message",
    "questionText" = excluded."questionText",
    "topicName"    = excluded."topicName",
    "reporterName" = excluded."reporterName",
    "createdAt"    = now()
  returning "id" into v_id;

  return jsonb_build_object('status', 200, 'id', v_id);
end;
$$;

revoke all on function public.kpss_report_question(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.kpss_report_question(text, text, text, text, text, text, text) to authenticated;
