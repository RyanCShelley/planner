-- Disciplines: practices kept on repeat (Scripture, workouts, dev time, reading), tracked as streaks.
-- They are not tasks: they never show in Inbox or task lists and don't count in task totals.
-- A day is either checked off (done) or excused (sick, travel); excused keeps the streak.
create table public.disciplines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  area_id uuid references public.areas on delete set null,
  role_id uuid references public.area_roles on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  icon text not null default 'flame',
  -- daily, weekdays (Mon-Fri), days (set days in `days`, 0 = Sunday), weekly (times_per_week, any days).
  cadence text not null default 'daily' check (cadence in ('daily','weekdays','days','weekly')),
  days smallint[] check (days <@ array[0,1,2,3,4,5,6]::smallint[]),
  times_per_week smallint check (times_per_week between 1 and 7),
  smallest text check (char_length(smallest) <= 200),
  why text check (char_length(why) <= 2000),
  start_date date not null default current_date,
  sort integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (cadence <> 'days' or cardinality(days) > 0),
  check (cadence <> 'weekly' or times_per_week is not null)
);
create index disciplines_user on public.disciplines (user_id, sort);

create table public.discipline_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  discipline_id uuid not null references public.disciplines on delete cascade,
  day date not null,
  status text not null default 'done' check (status in ('done','excused')),
  created_at timestamptz not null default now(),
  unique (discipline_id, day)
);
create index discipline_checks_user_day on public.discipline_checks (user_id, day);

grant select, insert, update, delete on public.disciplines, public.discipline_checks to authenticated;
alter table public.disciplines enable row level security;
alter table public.discipline_checks enable row level security;
create policy "own rows" on public.disciplines for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- A check-in can only point at one of your own disciplines.
create policy "own rows" on public.discipline_checks for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (
    select 1 from public.disciplines d where d.id = discipline_id and d.user_id = auth.uid()));
create trigger touch before update on public.disciplines
  for each row execute function public.touch_updated_at();

-- A role always belongs to the discipline's area (same rule as tasks and goals).
create function public.discipline_role() returns trigger language plpgsql security invoker
set search_path = public as $$
begin
  if new.role_id is not null and not exists (
       select 1 from area_roles r where r.id = new.role_id and r.area_id is not distinct from new.area_id) then
    new.role_id := null;
  end if;
  return new;
end $$;
create trigger discipline_role before insert or update of area_id, role_id on public.disciplines
  for each row execute function public.discipline_role();

alter publication supabase_realtime add table public.disciplines, public.discipline_checks;
