-- Teamwork work brief (Phase 5b): a short morning brief of your Teamwork tasks and @mentions on Today.
-- Helm only reads Teamwork. The API key is server-only: the browser can see that a connection exists,
-- switch the brief on or off, and disconnect, but it can never read the key back.

create table if not exists public.work_brief_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  site text not null check (site ~ '^[a-z0-9-]+\.(eu\.)?teamwork\.com$'),
  api_key text not null,
  teamwork_user_id bigint not null,
  teamwork_name text,
  teamwork_handle text,
  enabled boolean not null default true, -- the vacation switch
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.work_brief_settings enable row level security;
drop policy if exists "own rows" on public.work_brief_settings;
create policy "own rows" on public.work_brief_settings for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop trigger if exists touch on public.work_brief_settings;
create trigger touch before update on public.work_brief_settings
  for each row execute function public.touch_updated_at();

revoke all on public.work_brief_settings from anon, authenticated;
grant select (user_id, site, teamwork_user_id, teamwork_name, enabled, created_at, updated_at)
  on public.work_brief_settings to authenticated;
grant update (enabled) on public.work_brief_settings to authenticated;
grant delete on public.work_brief_settings to authenticated;
grant select, insert, update, delete on public.work_brief_settings to service_role;

-- One brief per person per day. Only the server writes them.
create table if not exists public.daily_briefs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  source text not null default 'teamwork',
  summary text not null default '',
  tasks jsonb not null default '[]',
  mentions jsonb not null default '[]',
  error text,
  created_at timestamptz not null default now(),
  unique (user_id, day, source)
);

alter table public.daily_briefs enable row level security;
drop policy if exists "own rows" on public.daily_briefs;
create policy "own rows" on public.daily_briefs for select using (user_id = auth.uid());

revoke all on public.daily_briefs from anon, authenticated;
grant select on public.daily_briefs to authenticated;
grant select, insert, update, delete on public.daily_briefs to service_role;

alter publication supabase_realtime add table public.work_brief_settings, public.daily_briefs;

-- 6:30 AM Eastern, Monday to Friday. pg_cron runs in UTC, so call at 10:30 and 11:30 UTC on weekdays
-- and let the API act only on the run that is 6:xx in New York (EDT or EST). Same Vault secret as 0019.
create or replace function private.dispatch_work_brief() returns void
language plpgsql security definer set search_path = '' as $$
declare secret text;
begin
  select s.decrypted_secret into secret from vault.decrypted_secrets s where s.name = 'helm_cron_secret';
  if secret is null then return; end if;
  perform net.http_get(
    url := 'https://planner-nine-steel.vercel.app/api/cron/work-brief',
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret),
    timeout_milliseconds := 120000
  );
end $$;

revoke execute on function private.dispatch_work_brief() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('helm-work-brief', '30 10,11 * * 1-5', 'select private.dispatch_work_brief()');
  else
    raise notice 'pg_cron not available: work brief schedule not created';
  end if;
end $$;
