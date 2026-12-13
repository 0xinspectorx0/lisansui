-- Global exam countdown date shared by every device (guests included).
-- NULL means each member's own exam preset is used.
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  exam_date_override date
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;
alter table public.app_settings enable row level security;
drop policy if exists app_settings_read on public.app_settings;
create policy app_settings_read on public.app_settings
  for select to anon, authenticated using (true);
drop policy if exists app_settings_admin_update on public.app_settings;
create policy app_settings_admin_update on public.app_settings
  for update to authenticated
  using (public.kpss_is_admin()) with check (public.kpss_is_admin());
revoke all on public.app_settings from public, anon, authenticated;
grant select on public.app_settings to anon, authenticated;
grant update (exam_date_override) on public.app_settings to authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_settings') then
    alter publication supabase_realtime add table public.app_settings;
  end if;
end $$;
