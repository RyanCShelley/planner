-- B1: reminders name the goal a task serves ("Title · toward Goal").
-- The return type changes, so the function is dropped and recreated.
drop function public.claim_task_reminders(timestamp);

create function public.claim_task_reminders(local_now timestamp)
returns table (
  item_id uuid, subscription_id uuid, scheduled_for timestamp,
  title text, goal_title text, endpoint text, p256dh text, auth text
)
language sql security definer
set search_path = ''
as $$
  with candidates as (
    select i.id as item_id, p.id as subscription_id, i.due_date + i.due_time as scheduled_for
    from public.items i
    join public.push_subscriptions p on p.user_id = i.user_id
    left join public.task_reminder_deliveries d
      on d.item_id = i.id and d.subscription_id = p.id and d.scheduled_for = i.due_date + i.due_time
    where i.done_at is null and i.due_time is not null and p.p256dh is not null and p.auth is not null
      and i.due_date + i.due_time between local_now - interval '30 minutes' and local_now
      and d.sent_at is null and (d.retry_after is null or d.retry_after <= now())
    order by i.due_date + i.due_time, i.id, p.id
    limit 40
  ), claimed as (
    insert into public.task_reminder_deliveries as d (item_id, subscription_id, scheduled_for, retry_after)
    select c.item_id, c.subscription_id, c.scheduled_for, now() + interval '5 minutes'
    from candidates c
    on conflict (item_id, subscription_id, scheduled_for) do update set retry_after = excluded.retry_after
    where d.sent_at is null and d.retry_after <= now()
    returning d.item_id, d.subscription_id, d.scheduled_for
  )
  select c.item_id, c.subscription_id, c.scheduled_for, i.title, g.goal as goal_title, p.endpoint, p.p256dh, p.auth
  from claimed c
  join public.items i on i.id = c.item_id
  join public.push_subscriptions p on p.id = c.subscription_id
  left join public.goals g on g.id = i.goal_id and g.user_id = i.user_id;
$$;

revoke execute on function public.claim_task_reminders(timestamp) from public, anon, authenticated;
grant execute on function public.claim_task_reminders(timestamp) to service_role;
