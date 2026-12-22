-- Step 1 foundation: hot-path indexes for Today, Tasks, Projects, Undo, and daily completions,
-- tighten execute permissions on item helper RPCs, and align claim_daily_prompts' evening
-- fallback with the 16:00 default introduced in 0045_day_deck.sql.

create index if not exists items_open_due
  on public.items (user_id, due_date)
  where done_at is null;

create index if not exists items_user_project
  on public.items (user_id, project_id)
  where project_id is not null;

create index if not exists items_open_area
  on public.items (user_id, area_id)
  where done_at is null;

create index if not exists items_prev_occurrence
  on public.items (previous_occurrence_id)
  where previous_occurrence_id is not null;

create index if not exists item_completions_user_at
  on public.item_completions (user_id, completed_at desc);

revoke execute on function public.reorder_items(uuid[]) from public, anon;
revoke execute on function public.merge_items(uuid, uuid[], text, text) from public, anon;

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
           coalesce(s.evening_time, '16:00') as evening_time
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
