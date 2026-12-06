-- KPSS net has quarter-point precision. Keep existing values and constraints.
alter table public.members alter column "netSum" type numeric(12,2);

-- Recover only what the retained test rows can prove. A repeated topic test
-- replaces its old user_tests row, so never decrease cumulative counters; only
-- recalculate net if the retained rows cover all recorded completions.
with totals as (
  select lower("memberEmail"::text) as email, count(*)::int as tests,
         sum("correct" + "wrong")::int as answered,
         sum("correct"::numeric - "wrong"::numeric / 4) as net
  from public.user_tests group by lower("memberEmail"::text)
), courses as (
  select lower("memberEmail"::text) as email, "courseId", least(count(*), 999)::int as n
  from public.user_tests where "courseId" in ('tarih','cografya','turkce','vatandaslik','guncel','genel')
  group by lower("memberEmail"::text), "courseId"
), usage as (
  select email, jsonb_object_agg("courseId", n) as counts from courses group by email
)
update public.members m set
  "testsCompleted" = greatest(m."testsCompleted", least(t.tests, 1000000)),
  "questionsSolved" = greatest(m."questionsSolved", least(t.answered, 100000000)),
  "netSum" = case when m."testsCompleted" <= t.tests
                  then greatest(-100000, least(100000000, t.net)) else m."netSum" end,
  "courseUsage" = coalesce((
    select jsonb_object_agg(k, greatest(coalesce((m."courseUsage" ->> k)::int, 0), coalesce((u.counts ->> k)::int, 0)))
    from (
      select k from (select jsonb_object_keys(m."courseUsage" || coalesce(u.counts, '{}'::jsonb)) as k) all_keys
      order by case when m."courseUsage" ? k then 0 else 1 end, k limit 12
    ) keys
  ), '{}'::jsonb)
from totals t left join usage u on u.email = t.email
where m.email::text = t.email;

-- UPDATE, not INSERT ... ON CONFLICT: the latter invokes the new-member insert
-- guard first and rejects nonzero counters. The UPDATE is atomic across devices.
create or replace function public.kpss_record_test_stats(
  p_user_id uuid, p_course_id text, p_correct integer, p_wrong integer, p_count_usage boolean
) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare v_member public.members%rowtype;
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() or public.kpss_session_email() = '' then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_course_id is null or p_course_id not in ('tarih','cografya','turkce','vatandaslik','guncel','genel')
     or p_correct is null or p_wrong is null or p_count_usage is null
     or p_correct < 0 or p_wrong < 0 or p_correct + p_wrong > 5000 then
    raise exception 'invalid test statistics' using errcode = '22023';
  end if;
  update public.members m set
    "testsCompleted" = m."testsCompleted" + 1,
    "questionsSolved" = m."questionsSolved" + p_correct + p_wrong,
    "netSum" = m."netSum" + p_correct::numeric - p_wrong::numeric / 4,
    "courseUsage" = case when p_count_usage then
      jsonb_set(m."courseUsage", array[p_course_id],
        to_jsonb(least(999, coalesce((m."courseUsage" ->> p_course_id)::int, 0) + 1)), true)
      else m."courseUsage" end
  where m.email::text = public.kpss_session_email() and m.status = 'active'
  returning m.* into v_member;
  if not found then raise exception 'active member not found' using errcode = '42501'; end if;
  return jsonb_build_object('testsCompleted', v_member."testsCompleted", 'questionsSolved', v_member."questionsSolved",
                            'netSum', v_member."netSum", 'courseUsage', v_member."courseUsage");
end;
$$;
revoke all on function public.kpss_record_test_stats(uuid, text, integer, integer, boolean) from public, anon;
grant execute on function public.kpss_record_test_stats(uuid, text, integer, integer, boolean) to authenticated;
