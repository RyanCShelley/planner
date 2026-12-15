-- 2026-12-15 remove pass: Ryan reads Teamwork directly and the Inbox filing-rules screen is gone,
-- so stop the two background jobs that fed them. Tables and data stay (work_brief_settings keeps the
-- Teamwork key for Send to Teamwork; daily_briefs, triage_feedback and triage_profiles stay as history,
-- and the last approved filing rules still guide area auto-filing).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'helm-work-brief') then
      perform cron.unschedule('helm-work-brief');
    end if;
    if exists (select 1 from cron.job where jobname = 'helm-triage-profiles') then
      perform cron.unschedule('helm-triage-profiles');
    end if;
  end if;
end $$;

drop function if exists private.dispatch_work_brief();
drop function if exists private.dispatch_profile_refresh();
