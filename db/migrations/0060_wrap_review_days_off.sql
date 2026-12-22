-- Part 5: Workday wrap, Daily review, and Days off (E1-E4).
-- 1. public.days_off: user-configured single days or ranges off (no Teamwork or Wrap; Daily review stays).
-- 2. public.day_checkins: wrapped_at, win_text, tonight_note, rating_scale (3 legacy vs 5 new), day_off_dismissed.
-- 3. public.user_settings: review_time (default 21:00, right after 5-9 family time; editable in Settings).
-- 4. public.wins: allow kind = 'daily' for Daily review wins.
-- 5. claim_daily_prompts: add 'review' reminder (every day) and skip morning/evening on days_off.

create table public.days_off (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  label text not null default 'Day off' check (char_length(label) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index days_off_user_dates on public.days_off (user_id, start_date, end_date);

revoke all on public.days_off from anon, authenticated;
grant select, insert, update, delete on public.days_off to authenticated;
alter table public.days_off enable row level security;
create policy "own rows" on public.days_off for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger touch before update on public.days_off
  for each row execute function public.touch_updated_at();
alter publication supabase_realtime add table public.days_off;

alter table public.day_checkins
  add column if not exists wrapped_at timestamptz,
  add column if not exists win_text text check (win_text is null or char_length(win_text) <= 300),
  add column if not exists tonight_note text check (tonight_note is null or char_length(tonight_note) <= 400),
  add column if not exists rating_scale smallint not null default 3 check (rating_scale in (3, 5)),
  add column if not exists day_off_dismissed boolean not null default false;

alter table public.user_settings
  add column if not exists review_time time not null default '21:00';

alter table public.wins drop constraint if exists wins_kind_check;
alter table public.wins add constraint wins_kind_check
  check (kind in ('three', 'streak', 'milestone', 'project', 'goal', 'daily'));

alter table public.daily_prompt_deliveries drop constraint if exists daily_prompt_deliveries_kind_check;
alter table public.daily_prompt_deliveries add constraint daily_prompt_deliveries_kind_check
  check (kind in ('morning', 'evening', 'review', 'needs'));

create or replace function public.claim_daily_prompts(local_now timestamp)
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
           coalesce(s.evening_time, '16:00') as evening_time,
           coalesce(s.review_time, '21:00') as review_time,
           exists (
             select 1 from public.days_off d
             where d.user_id = p.user_id
               and local_now::date between d.start_date and d.end_date
           ) as is_day_off
    from public.push_subscriptions p
    left join public.user_settings s on s.user_id = p.user_id
    where p.p256dh is not null and p.auth is not null
  ), due as (
    select st.user_id, st.subscription_id, k.kind, local_now::date as day
    from settings st
    cross join lateral (values
      ('morning', st.morning_time, st.on_ and not st.is_day_off),
      ('evening', st.evening_time, st.on_ and not st.is_day_off),
      ('review',  st.review_time,  st.on_),
      ('needs',   time '20:00',    st.needs_on and extract(dow from local_now) = 0)
    ) as k(kind, at, on_)
    where k.on_ and local_now::date + k.at between local_now - interval '30 minutes' and local_now
  ), stale as (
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
