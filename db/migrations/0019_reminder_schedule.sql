-- Supabase runs the reminder scheduler (Vercel Cron never registered for this project).
-- Every minute, pg_cron calls /api/push/reminders on the production app with CRON_SECRET read from Vault.
-- One-time setup in the Supabase SQL editor, with the same value as CRON_SECRET in Vercel:
--   select vault.create_secret('<CRON_SECRET>', 'helm_cron_secret');
-- Until that secret exists the job does nothing, so local and CI databases never call production.
-- Check it:  select * from cron.job_run_details order by start_time desc limit 5;
--            select status_code, content from net._http_response order by created desc limit 5;
create schema if not exists private;

create or replace function private.dispatch_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare secret text;
begin
  select s.decrypted_secret into secret from vault.decrypted_secrets s where s.name = 'helm_cron_secret';
  if secret is null then return; end if;
  perform net.http_get(
    url := 'https://planner-nine-steel.vercel.app/api/push/reminders',
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret),
    timeout_milliseconds := 30000
  );
end $$;

revoke execute on function private.dispatch_reminders() from public, anon, authenticated;

-- Plain Postgres (local --shim runs) has no pg_cron or pg_net; Supabase has both.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule('helm-reminders', '* * * * *', 'select private.dispatch_reminders()');
  else
    raise notice 'pg_cron/pg_net not available: reminder schedule not created';
  end if;
end $$;
