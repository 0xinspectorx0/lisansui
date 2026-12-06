-- A single server-side setting shared by signed-in users and guests.
create table if not exists public.app_maintenance (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default false,
  title text not null default 'Bakım modu açık' check (char_length(title) <= 200),
  message text not null default 'KPSS Asistanı şu anda bakımda. Kısa süre içinde yeniden yayındayız.' check (char_length(message) <= 2000)
);
insert into public.app_maintenance (id) values (1) on conflict (id) do nothing;
alter table public.app_maintenance enable row level security;
drop policy if exists app_maintenance_read on public.app_maintenance;
create policy app_maintenance_read on public.app_maintenance for select to anon, authenticated using (true);
drop policy if exists app_maintenance_admin_update on public.app_maintenance;
create policy app_maintenance_admin_update on public.app_maintenance for update to authenticated
  using (public.kpss_is_admin()) with check (public.kpss_is_admin());
revoke all on public.app_maintenance from public, anon, authenticated;
grant select on public.app_maintenance to anon, authenticated;
grant update (enabled, title, message) on public.app_maintenance to authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_maintenance') then
    alter publication supabase_realtime add table public.app_maintenance;
  end if;
end $$;
