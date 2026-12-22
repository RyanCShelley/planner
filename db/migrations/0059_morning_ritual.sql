-- Part 4: Morning ritual (D1-D6)
-- Adds Helm's daily brief, Up next (up to 4 tasks), morning Personal development check-off,
-- and morning completion timestamp to day_checkins. Updates Devotional prompt 3 to
-- "How does this apply to me?".

alter table public.day_checkins
  add column if not exists daily_brief text check (daily_brief is null or char_length(daily_brief) <= 600),
  add column if not exists up_next_ids uuid[] not null default '{}' check (cardinality(up_next_ids) <= 4),
  add column if not exists personal_dev_done boolean not null default false,
  add column if not exists morning_completed_at timestamptz;

-- Align Devotional notebook prompt 3 with the new Morning ritual (D1).
update public.notebooks
set prompts = array_replace(prompts, 'What do I need to change?', 'How does this apply to me?')
where key = 'devotional'
  and 'What do I need to change?' = any(prompts);

create or replace function public.seed_notebooks_for(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('seed_notebooks:' || uid::text));
  if exists (select 1 from public.notebooks where user_id = uid) then return; end if;
  insert into public.notebooks (user_id, key, name, icon, prompts, ai_read, find_commitments, sort, ink) values
    (uid, 'devotional', 'Devotional', '✝️',
      array['What did I just read?', 'What stuck out?', 'How does this apply to me?', 'Prayer'], true, false, 1, false),
    (uid, 'sunday', 'Sunday', '⛪', '{}', true, true, 2, true),
    (uid, 'growth', 'Personal development', '🌱',
      array['What did I read, hear or practice?', 'Key idea', 'How I''ll use it'], true, false, 3, false),
    (uid, 'coaching', 'Coaching', '🧭',
      array['What came up', 'What I''m taking away', 'Commitments'], true, true, 4, false);
end $$;
revoke execute on function public.seed_notebooks_for(uuid) from public, anon, authenticated;
