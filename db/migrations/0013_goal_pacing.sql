-- B4 + B5: milestones for pacing and an opt-in weekly target with week freezes.
-- Both attach to a project (where Ryan plans) or to a goal. Weekly targets are off (null) until switched on.
alter table public.goals
  add column start_date date,
  add column weekly_target int check (weekly_target is null or weekly_target between 1 and 50);
update public.goals set start_date = (created_at at time zone 'America/New_York')::date where start_date is null;
alter table public.goals
  alter column start_date set default ((now() at time zone 'America/New_York')::date),
  alter column start_date set not null;

alter table public.projects
  add column weekly_target int check (weekly_target is null or weekly_target between 1 and 50);

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid references public.projects on delete cascade,
  goal_id uuid references public.goals on delete cascade,
  title text not null,
  sort int not null default 0,
  due_date date,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(project_id, goal_id) = 1)
);
create index milestones_project on public.milestones (user_id, project_id, sort);
create index milestones_goal on public.milestones (user_id, goal_id, sort);

create table public.week_freezes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid references public.projects on delete cascade,
  goal_id uuid references public.goals on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(project_id, goal_id) = 1),
  unique (project_id, week_start),
  unique (goal_id, week_start)
);

create index item_completions_project on public.item_completions (user_id, project_id, completed_at);

grant select, insert, update, delete on public.milestones, public.week_freezes to authenticated;

do $$
declare t text;
begin
  foreach t in array array['milestones', 'week_freezes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all
                    using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create trigger touch before update on public.%I
                    for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

alter publication supabase_realtime add table public.milestones, public.week_freezes;
