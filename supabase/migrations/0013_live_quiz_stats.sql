-- Each quiz answer and completion has a stable id, so retrying a failed request
-- never counts it twice. The event tables are writable only through the checked RPCs.
create table if not exists public.quiz_stat_answers (
  "userId" uuid not null,
  "sessionId" text not null check (char_length("sessionId") between 1 and 100),
  "questionIndex" integer not null check ("questionIndex" between 0 and 4999),
  "isCorrect" boolean not null,
  primary key ("userId", "sessionId", "questionIndex")
);
create table if not exists public.quiz_stat_sessions (
  "userId" uuid not null,
  "sessionId" text not null check (char_length("sessionId") between 1 and 100),
  primary key ("userId", "sessionId")
);
alter table public.quiz_stat_answers enable row level security;
alter table public.quiz_stat_sessions enable row level security;
-- No direct writes: otherwise a client could forge event keys and make retries
-- skip or misapply counter updates. RPCs explicitly authorize the session below.
revoke all on public.quiz_stat_answers, public.quiz_stat_sessions from public, anon, authenticated;

-- Lock the member before checking the event so concurrent devices/retries cannot
-- both increment the counter. A changed answer adjusts net, not question count.
create or replace function public.kpss_record_quiz_answer(
  p_user_id uuid, p_session_id text, p_question_index integer, p_is_correct boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_member public.members%rowtype; v_old boolean; v_exists boolean;
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() or public.kpss_session_email() = '' then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_session_id is null or char_length(p_session_id) not between 1 and 100
     or p_question_index is null or p_question_index not between 0 and 4999 or p_is_correct is null then
    raise exception 'invalid answer statistics' using errcode = '22023';
  end if;
  select * into v_member from public.members m
    where m.email::text = public.kpss_session_email() and m.status = 'active' for update;
  if not found then raise exception 'active member not found' using errcode = '42501'; end if;
  select "isCorrect" into v_old from public.quiz_stat_answers
    where "userId" = p_user_id and "sessionId" = p_session_id and "questionIndex" = p_question_index;
  v_exists := found;
  if not v_exists then
    insert into public.quiz_stat_answers values (p_user_id, p_session_id, p_question_index, p_is_correct);
    update public.members set "questionsSolved" = "questionsSolved" + 1,
      "netSum" = "netSum" + case when p_is_correct then 1 else -0.25 end
      where email = v_member.email returning * into v_member;
  elsif v_old is distinct from p_is_correct then
    update public.quiz_stat_answers set "isCorrect" = p_is_correct
      where "userId" = p_user_id and "sessionId" = p_session_id and "questionIndex" = p_question_index;
    update public.members set "netSum" = "netSum" + case when p_is_correct then 1.25 else -1.25 end
      where email = v_member.email returning * into v_member;
  end if;
  return jsonb_build_object('testsCompleted', v_member."testsCompleted", 'questionsSolved', v_member."questionsSolved",
    'netSum', v_member."netSum", 'courseUsage', v_member."courseUsage");
end $$;

-- Finishing a test changes only completed-test/quota counters. Answer totals
-- were already recorded, including when the student exits without finishing.
create or replace function public.kpss_finish_quiz_stats(
  p_user_id uuid, p_session_id text, p_course_id text, p_count_usage boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_member public.members%rowtype; v_inserted integer;
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() or public.kpss_session_email() = '' then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_session_id is null or char_length(p_session_id) not between 1 and 100
     or p_course_id is null or p_course_id not in ('tarih','cografya','turkce','vatandaslik','guncel','genel')
     or p_count_usage is null then raise exception 'invalid quiz statistics' using errcode = '22023'; end if;
  select * into v_member from public.members m
    where m.email::text = public.kpss_session_email() and m.status = 'active' for update;
  if not found then raise exception 'active member not found' using errcode = '42501'; end if;
  insert into public.quiz_stat_sessions values (p_user_id, p_session_id) on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted > 0 then
    update public.members set "testsCompleted" = "testsCompleted" + 1,
      "courseUsage" = case when p_count_usage then jsonb_set("courseUsage", array[p_course_id],
        to_jsonb(least(999, coalesce(("courseUsage" ->> p_course_id)::int, 0) + 1)), true)
        else "courseUsage" end
      where email = v_member.email returning * into v_member;
  end if;
  return jsonb_build_object('testsCompleted', v_member."testsCompleted", 'questionsSolved', v_member."questionsSolved",
    'netSum', v_member."netSum", 'courseUsage', v_member."courseUsage");
end $$;
revoke all on function public.kpss_record_quiz_answer(uuid, text, integer, boolean) from public, anon;
revoke all on function public.kpss_finish_quiz_stats(uuid, text, text, boolean) from public, anon;
grant execute on function public.kpss_record_quiz_answer(uuid, text, integer, boolean) to authenticated;
grant execute on function public.kpss_finish_quiz_stats(uuid, text, text, boolean) to authenticated;

-- Supabase Realtime retains RLS; clients use authenticated tokens.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'members') then
    alter publication supabase_realtime add table public.members;
  end if;
end $$;
