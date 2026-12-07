-- Watch / Shortcut capture (/api/capture).
-- 1. Items remember where they came from ("Apple Watch", "Mac", ...). Null = typed in Helm.
alter table public.items add column if not exists source text check (char_length(source) <= 40);

-- 2. Each capture token may be used at most N times an hour. The counter lives on the token row,
--    in columns the browser cannot read or write.
alter table public.capture_tokens add column if not exists window_start timestamptz;
alter table public.capture_tokens add column if not exists window_count int not null default 0;

-- Resolves a live token to its owner, marks it used and counts it against the hourly limit.
-- Returns no row for an unknown or revoked token; allowed = false when the limit is reached.
create or replace function public.capture_token_use(p_hash text, p_max_per_hour int)
returns table (user_id uuid, allowed boolean)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  update public.capture_tokens t
     set last_used_at = now(),
         window_start = case when t.window_start is null or t.window_start < now() - interval '1 hour'
                             then now() else t.window_start end,
         window_count = case when t.window_start is null or t.window_start < now() - interval '1 hour'
                             then 1 else t.window_count + 1 end
   where t.token_hash = p_hash and t.revoked_at is null
  returning t.user_id, t.window_count <= p_max_per_hour;
end $$;

revoke all on function public.capture_token_use(text, int) from public, anon, authenticated;
grant execute on function public.capture_token_use(text, int) to service_role;

-- Replaced by capture_token_use (nothing called it yet).
drop function if exists public.capture_token_owner(text);
