-- B6: Today's three (up to three tasks picked for a day, pinned at the top of Today) and the
-- morning and evening prompts that ask for them and close the day.

-- A pick is the day it was picked for and its place (1-3). At most three a day.
alter table public.items
  add column picked_for date,
  add column pick_rank smallint check (pick_rank between 1 and 3),
  add constraint items_pick_complete check ((picked_for is null) = (pick_rank is null));
create unique index items_one_pick_per_slot on public.items (user_id, picked_for, pick_rank) where picked_for is not null;

-- When the daily prompts arrive (Ryan's local time) and whether they are on.
create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  daily_prompts boolean not null default true,
  morning_time time not null default '07:30',
  evening_time time not null default '20:30',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.user_settings to authenticated;
alter table public.user_settings enable row level security;
create policy "own rows" on public.user_settings for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger touch before update on public.user_settings
  for each row execute function public.touch_updated_at();
alter publication supabase_realtime add table public.user_settings;

-- One morning and one evening prompt per device per day; the scheduler claims them like task reminders.
create table public.daily_prompt_deliveries (
  subscription_id uuid not null references public.push_subscriptions on delete cascade,
  kind text not null check (kind in ('morning', 'evening')),
  day date not null,
  retry_after timestamptz not null,
  sent_at timestamptz,
  primary key (subscription_id, kind, day)
);
alter table public.daily_prompt_deliveries enable row level security;
revoke all on public.daily_prompt_deliveries from anon, authenticated;
grant select, update on public.daily_prompt_deliveries to service_role;

-- Prompts due in the last 30 minutes (users without a settings row get the defaults), with what the
-- message needs: how many picks today, and how many of them are done.
create function public.claim_daily_prompts(local_now timestamp)
returns table (
  subscription_id uuid, kind text, day date, endpoint text, p256dh text, auth text,
  picks int, picks_done int, open_today int
)
language sql security definer
set search_path = ''
as $$
  with settings as (
    select p.user_id, p.id as subscription_id,
           coalesce(s.daily_prompts, true) as on_,
           coalesce(s.morning_time, '07:30') as morning_time,
           coalesce(s.evening_time, '20:30') as evening_time
    from public.push_subscriptions p
    left join public.user_settings s on s.user_id = p.user_id
    where p.p256dh is not null and p.auth is not null
  ), due as (
    select st.user_id, st.subscription_id, k.kind, local_now::date as day
    from settings st
    cross join lateral (values ('morning', st.morning_time), ('evening', st.evening_time)) as k(kind, at)
    where st.on_ and local_now::date + k.at between local_now - interval '30 minutes' and local_now
  ), candidates as (
    select d.* from due d
    left join public.daily_prompt_deliveries x
      on x.subscription_id = d.subscription_id and x.kind = d.kind and x.day = d.day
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
         (select count(*)::int from public.items i where i.user_id = p.user_id and i.done_at is null and i.due_date <= cl.day)
  from claimed cl
  join public.push_subscriptions p on p.id = cl.subscription_id;
$$;
revoke execute on function public.claim_daily_prompts(timestamp) from public, anon, authenticated;
grant execute on function public.claim_daily_prompts(timestamp) to service_role;
