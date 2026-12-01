-- Helm's processing profile: plain-language filing rules distilled from triage_feedback.
-- Each refresh (weekly job or the Refresh button) writes a new DRAFT version. Organize uses only the latest
-- APPROVED version, so nothing Helm infers reaches the prompt until the person has reviewed it.
create table public.triage_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  version int not null check (version > 0),
  -- An array of short rule strings, e.g. "Church music emails → Faith · Sunday Music · 15 min".
  rules jsonb not null check (jsonb_typeof(rules) = 'array' and jsonb_array_length(rules) <= 40),
  status text not null default 'draft' check (status in ('draft', 'approved', 'discarded')),
  -- auto: distilled by Helm; edited: the person changed a version by hand.
  source text not null default 'auto' check (source in ('auto', 'edited')),
  -- How many logged decisions the distillation read (0 for hand edits).
  decisions int not null default 0,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  unique (user_id, version)
);
create index triage_profiles_latest on public.triage_profiles (user_id, version desc);

grant select, insert, update on public.triage_profiles to authenticated;
alter table public.triage_profiles enable row level security;
create policy "own rows" on public.triage_profiles for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Weekly refresh: Sunday 9 PM Eastern (02:00 UTC Monday), before the weekly review.
-- Same Vault secret as the reminder job (0019); does nothing until that secret exists.
create or replace function private.dispatch_profile_refresh() returns void
language plpgsql security definer set search_path = '' as $$
declare secret text;
begin
  select s.decrypted_secret into secret from vault.decrypted_secrets s where s.name = 'helm_cron_secret';
  if secret is null then return; end if;
  perform net.http_get(
    url := 'https://planner-nine-steel.vercel.app/api/cron/triage-profiles',
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret),
    timeout_milliseconds := 60000
  );
end $$;

revoke execute on function private.dispatch_profile_refresh() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('helm-triage-profiles', '0 2 * * 1', 'select private.dispatch_profile_refresh()');
  else
    raise notice 'pg_cron not available: profile refresh schedule not created';
  end if;
end $$;
