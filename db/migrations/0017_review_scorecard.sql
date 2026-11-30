-- B8: the weekly review's scorecard and idle goals.

-- "Keep" on an idle goal restarts its idle clock without inventing activity.
alter table public.goals add column idle_kept_at timestamptz;

-- When each goal last had a completed action. security_invoker, so it only ever sees the caller's rows.
create view public.goal_last_activity with (security_invoker = true) as
  select goal_id, max(completed_at) as last_done_at
  from public.item_completions
  where goal_id is not null
  group by goal_id;
grant select on public.goal_last_activity to authenticated;
