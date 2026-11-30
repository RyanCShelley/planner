-- Only invited emails can create an account. Accounts that already exist are not affected.
-- Applies to every sign-in method (Google, email/password, admin API), because it runs on auth.users itself.
-- Add someone:   insert into private.signup_allowlist (entry) values ('name@example.com');
-- Whole domain:  insert into private.signup_allowlist (entry) values ('@example.com');
-- The private schema is not exposed through the Supabase API, so the list can't be read or edited from the app.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.signup_allowlist (
  entry text primary key check (entry = lower(entry) and entry like '%@%'),
  created_at timestamptz not null default now()
);

create or replace function private.enforce_signup_allowlist() returns trigger
language plpgsql security definer set search_path = '' as $$
declare e text := lower(coalesce(new.email, ''));
begin
  if e = '' or not exists (
    select 1 from private.signup_allowlist a
    where a.entry = e or (left(a.entry, 1) = '@' and e like '%' || a.entry)
  ) then
    raise exception 'Sign-up is invite only' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

revoke execute on function private.enforce_signup_allowlist() from public, anon, authenticated;

drop trigger if exists enforce_signup_allowlist on auth.users;
create trigger enforce_signup_allowlist before insert on auth.users
  for each row execute function private.enforce_signup_allowlist();
