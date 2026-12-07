-- Celebrations 4b: a Sunday 8 PM nudge toward the least-fed of the six needs, and the private
-- "What do I need?" resets menu (restorative five-minute things; never logged as wins).

-- The Sunday needs check-in can be switched off.
alter table public.user_settings add column needs_push boolean not null default true;

-- Resets: Ryan's own list by what he's short on. Private, so nothing records when one is used.
create table public.resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('comfort', 'energy', 'significance', 'avoiding')),
  title text not null check (char_length(title) between 1 and 200),
  minutes smallint not null default 5 check (minutes between 1 and 60),
  sort integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index resets_user on public.resets (user_id, kind, sort);
grant select, insert, update on public.resets to authenticated;
alter table public.resets enable row level security;
create policy "own rows" on public.resets for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger touch before update on public.resets
  for each row execute function public.touch_updated_at();
alter publication supabase_realtime add table public.resets;

-- Seeded once from Ryan's list; he edits it from there.
create or replace function public.seed_resets() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('seed_resets:' || auth.uid()::text));
  if exists (select 1 from public.resets where user_id = auth.uid()) then return; end if;
  insert into public.resets (kind, title, minutes, sort) values
    ('comfort', 'Step outside with no phone for five minutes', 5, 1),
    ('comfort', 'Lie flat on the floor and do actual nothing', 5, 2),
    ('comfort', 'Guitar: one thing just for you. Or a five-minute examen or a Psalm.', 5, 3),
    ('comfort', 'Listen to music and zone out for a few', 5, 4),
    ('energy', 'Walk, ideally outside', 10, 1),
    ('energy', 'Pushups or two minutes of mobility', 2, 2),
    ('energy', 'Anything with your hands', 10, 3),
    ('significance', 'Text one person genuine, specific appreciation', 2, 1),
    ('significance', 'Finish one small thing in 10 minutes', 10, 2),
    ('avoiding', 'Ask: what am I avoiding right now?', 1, 1),
    ('avoiding', 'Do the two-minute version of it', 2, 2);
end $$;
revoke execute on function public.seed_resets() from public, anon;
grant execute on function public.seed_resets() to authenticated;

-- The Sunday check-in rides the daily prompt scheduler as a third kind.
alter table public.daily_prompt_deliveries drop constraint daily_prompt_deliveries_kind_check;
alter table public.daily_prompt_deliveries add constraint daily_prompt_deliveries_kind_check
  check (kind in ('morning', 'evening', 'needs'));

-- The need fed least recently by a picked celebration (never fed first, in the app's order), and
-- how many days ago. Only needs quiet for two weeks or more are worth a push.
create function private.stalest_need(uid uuid, at timestamptz)
returns table (need text, days int)
language sql stable security definer set search_path = '' as $$
  select n.need, (extract(epoch from at - max(w.celebrated_at)) / 86400)::int
  from (values ('certainty', 1), ('variety', 2), ('significance', 3), ('connection', 4), ('growth', 5), ('contribution', 6)) as n(need, ord)
  left join public.wins w on w.user_id = uid and w.need = n.need and w.celebrated_at is not null
  group by n.need, n.ord
  order by max(w.celebrated_at) asc nulls first, n.ord
  limit 1;
$$;
revoke execute on function private.stalest_need(uuid, timestamptz) from public, anon, authenticated;

drop function public.claim_daily_prompts(timestamp);
create function public.claim_daily_prompts(local_now timestamp)
returns table (
  subscription_id uuid, kind text, day date, endpoint text, p256dh text, auth text,
  picks int, picks_done int, open_today int, need text, need_days int
)
language sql security definer
set search_path = ''
as $$
  with settings as (
    select p.user_id, p.id as subscription_id,
           coalesce(s.daily_prompts, true) as on_,
           coalesce(s.needs_push, true) as needs_on,
           coalesce(s.morning_time, '07:30') as morning_time,
           coalesce(s.evening_time, '20:30') as evening_time
    from public.push_subscriptions p
    left join public.user_settings s on s.user_id = p.user_id
    where p.p256dh is not null and p.auth is not null
  ), due as (
    select st.user_id, st.subscription_id, k.kind, local_now::date as day
    from settings st
    cross join lateral (values ('morning', st.morning_time, st.on_), ('evening', st.evening_time, st.on_),
                               ('needs', time '20:00', st.needs_on and extract(dow from local_now) = 0)) as k(kind, at, on_)
    where k.on_ and local_now::date + k.at between local_now - interval '30 minutes' and local_now
  ), stale as (
    -- A needs check-in goes out only when some need has gone two weeks (or ever) without a celebration.
    select d.*, sn.need, sn.days from due d
    left join lateral private.stalest_need(d.user_id, now()) sn on d.kind = 'needs'
    where d.kind <> 'needs' or sn.days is null or sn.days >= 14
  ), candidates as (
    select s.* from stale s
    left join public.daily_prompt_deliveries x
      on x.subscription_id = s.subscription_id and x.kind = s.kind and x.day = s.day
    where x.sent_at is null and (x.retry_after is null or x.retry_after <= now())
    limit 40
  ), claimed as (
    insert into public.daily_prompt_deliveries as x (subscription_id, kind, day, retry_after)
    select c.subscription_id, c.kind, c.day, now() + interval '5 minutes' from candidates c
    on conflict (subscription_id, kind, day) do update set retry_after = excluded.retry_after
    where x.sent_at is null and x.retry_after <= now()
    returning x.subscription_id, x.kind, x.day
  )
  select cl.subscription_id, cl.kind, cl.day, p.endpoint, p.p256dh, p.auth,
         (select count(*)::int from public.items i where i.user_id = p.user_id and i.picked_for = cl.day),
         (select count(*)::int from public.items i where i.user_id = p.user_id and i.picked_for = cl.day and i.done_at is not null),
         (select count(*)::int from public.items i where i.user_id = p.user_id and i.done_at is null and i.due_date <= cl.day),
         c.need, c.days
  from claimed cl
  join candidates c on c.subscription_id = cl.subscription_id and c.kind = cl.kind and c.day = cl.day
  join public.push_subscriptions p on p.id = cl.subscription_id;
$$;
revoke execute on function public.claim_daily_prompts(timestamp) from public, anon, authenticated;
grant execute on function public.claim_daily_prompts(timestamp) to service_role;
