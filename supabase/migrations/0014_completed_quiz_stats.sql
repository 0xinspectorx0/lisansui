-- A finished quiz is committed once, atomically with all of its counters.
-- Keep the previous event tables/RPCs for already queued clients.
create table if not exists public.completed_quiz_stat_sessions (
  "userId" uuid not null,
  "sessionId" text not null check (char_length("sessionId") between 1 and 100),
  primary key ("userId", "sessionId")
);
alter table public.completed_quiz_stat_sessions enable row level security;
revoke all on public.completed_quiz_stat_sessions from public, anon, authenticated;

create or replace function public.kpss_record_completed_quiz(
  p_user_id uuid, p_session_id text, p_course_id text,
  p_correct integer, p_wrong integer, p_count_usage boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_member public.members%rowtype; v_inserted integer;
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() or public.kpss_session_email() = '' then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_session_id is null or char_length(p_session_id) not between 1 and 100
     or p_course_id is null or p_course_id not in ('tarih','cografya','turkce','vatandaslik','guncel','genel')
     or p_correct is null or p_wrong is null or p_correct < 0 or p_wrong < 0
     or p_correct::bigint + p_wrong::bigint > 5000 or p_count_usage is null then
    raise exception 'invalid quiz statistics' using errcode = '22023';
  end if;
  select * into v_member from public.members m
    where m.email::text = public.kpss_session_email() and m.status = 'active' for update;
  if not found then raise exception 'active member not found' using errcode = '42501'; end if;
  insert into public.completed_quiz_stat_sessions values (p_user_id, p_session_id) on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted > 0 then
    update public.members set
      "testsCompleted" = "testsCompleted" + 1,
      "questionsSolved" = "questionsSolved" + p_correct + p_wrong,
      "netSum" = "netSum" + p_correct::numeric - p_wrong::numeric / 4,
      "courseUsage" = case when p_count_usage then jsonb_set("courseUsage", array[p_course_id],
        to_jsonb(least(999, coalesce(("courseUsage" ->> p_course_id)::int, 0) + 1)), true)
        else "courseUsage" end
      where email = v_member.email returning * into v_member;
  end if;
  return jsonb_build_object('testsCompleted', v_member."testsCompleted", 'questionsSolved', v_member."questionsSolved",
    'netSum', v_member."netSum", 'courseUsage', v_member."courseUsage");
end $$;
revoke all on function public.kpss_record_completed_quiz(uuid, text, text, integer, integer, boolean) from public, anon;
grant execute on function public.kpss_record_completed_quiz(uuid, text, text, integer, integer, boolean) to authenticated;
