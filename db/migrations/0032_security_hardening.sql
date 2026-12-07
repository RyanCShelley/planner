-- Security hardening (Dec 2026).
--
-- 1. Google tokens are write-only from the browser. The refresh token lets anyone holding it edit and delete
--    calendar events (scope calendar.events), so only the server reads it, with the service role key.
--    The signed-in user sees the non-secret columns, can disconnect (delete), and saves new tokens only
--    through save_google_tokens() (an upsert needs SELECT on the columns it touches, which we no longer grant).
revoke all on public.user_integrations from anon, authenticated;
grant select (id, user_id, provider, expires_at, calendar_id, scope, created_at, updated_at)
  on public.user_integrations to authenticated;
grant delete on public.user_integrations to authenticated;
grant select, insert, update, delete on public.user_integrations to service_role;

create or replace function public.save_google_tokens(
  p_access_token text,
  p_refresh_token text default null,
  p_expires_in int default 3600
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if coalesce(p_access_token, '') = '' then
    raise exception 'missing access token' using errcode = '22023';
  end if;
  insert into public.user_integrations as u (user_id, provider, access_token, refresh_token, expires_at, scope)
  values (uid, 'google_calendar', p_access_token, nullif(p_refresh_token, ''),
          now() + make_interval(secs => greatest(coalesce(p_expires_in, 3600), 60)), null)
  on conflict (user_id, provider) do update
     set access_token = excluded.access_token,
         -- Google sends a refresh token only on first consent; keep the stored one otherwise.
         refresh_token = coalesce(excluded.refresh_token, u.refresh_token),
         expires_at = excluded.expires_at,
         scope = null; -- the API re-checks which Google scopes this token has
end $$;

revoke all on function public.save_google_tokens(text, text, int) from public, anon;
grant execute on function public.save_google_tokens(text, text, int) to authenticated;

-- 2. Loop guard for AI calls: a per-user, per-minute counter. This is not a spending cap. It stops a runaway
--    client (a render loop, a retry storm) from making hundreds of model calls a minute.
create table if not exists private.ai_call_windows (
  user_id uuid not null references auth.users on delete cascade,
  window_start timestamptz not null,
  calls int not null default 0,
  primary key (user_id, window_start)
);

create or replace function public.ai_call_allowed(max_per_minute int default 30)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  win timestamptz := date_trunc('minute', now());
  n int;
begin
  if uid is null then
    return false;
  end if;
  insert into private.ai_call_windows as w (user_id, window_start, calls)
  values (uid, win, 1)
  on conflict (user_id, window_start) do update set calls = w.calls + 1
  returning w.calls into n;
  -- Keep the table tiny: drop this user's old windows.
  delete from private.ai_call_windows where user_id = uid and window_start < win - interval '1 hour';
  return n <= max_per_minute;
end $$;

revoke all on function public.ai_call_allowed(int) from public, anon;
grant execute on function public.ai_call_allowed(int) to authenticated;

-- 3. Personal capture tokens (for the Apple Shortcut / watch capture that comes next).
--    Only a SHA-256 hash is stored; the token itself is shown once when it's made. Tokens are revocable
--    and record when they were last used. Only the server (service role) can turn a token into a user.
create table if not exists public.capture_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  label text not null default 'Capture',
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists capture_tokens_user on public.capture_tokens (user_id, created_at);

alter table public.capture_tokens enable row level security;
drop policy if exists "own rows" on public.capture_tokens;
create policy "own rows" on public.capture_tokens for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.capture_tokens from anon, authenticated;
grant select (id, user_id, label, created_at, last_used_at, revoked_at) on public.capture_tokens to authenticated;
grant insert (label, token_hash) on public.capture_tokens to authenticated;
grant update (label, revoked_at) on public.capture_tokens to authenticated;
grant delete on public.capture_tokens to authenticated;

create or replace function public.capture_token_owner(p_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid;
begin
  update public.capture_tokens
     set last_used_at = now()
   where token_hash = p_hash and revoked_at is null
  returning user_id into uid;
  return uid;
end $$;

revoke all on function public.capture_token_owner(text) from public, anon, authenticated;
grant execute on function public.capture_token_owner(text) to service_role;
