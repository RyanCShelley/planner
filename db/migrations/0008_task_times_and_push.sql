alter table public.items
  add column due_time time,
  add constraint items_due_time_requires_date check (due_time is null or due_date is not null);

-- 0001 created this table before 0006's CREATE TABLE IF NOT EXISTS.
alter table public.push_subscriptions
  add column if not exists keys jsonb,
  add column if not exists p256dh text,
  add column if not exists auth text,
  add column if not exists device_label text;

update public.push_subscriptions
set p256dh = coalesce(p256dh, keys->>'p256dh'),
    auth = coalesce(auth, keys->>'auth')
where p256dh is null or auth is null;

alter table public.push_subscriptions alter column keys drop not null;

create unique index if not exists push_subscriptions_user_endpoint_idx
  on public.push_subscriptions (user_id, endpoint);
