-- B3: a log of every completion. Deleting a task or finishing a repeating one keeps its history,
-- so weekly counts, streaks, scorecards and idle goals are simple queries.
create table public.item_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  item_id uuid references public.items on delete set null,
  goal_id uuid references public.goals on delete set null,
  area_id uuid references public.areas on delete set null,
  project_id uuid references public.projects on delete set null,
  completed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index item_completions_goal on public.item_completions (user_id, goal_id, completed_at);
create index item_completions_area on public.item_completions (user_id, area_id, completed_at);
create index item_completions_item on public.item_completions (item_id);

grant select, insert, update, delete on public.item_completions to authenticated;
alter table public.item_completions enable row level security;
create policy "own rows" on public.item_completions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger touch before update on public.item_completions
  for each row execute function public.touch_updated_at();

-- One row for every task already done, dated when it was done.
insert into public.item_completions (user_id, item_id, goal_id, area_id, project_id, completed_at)
select user_id, id, goal_id, area_id, project_id, done_at from public.items where done_at is not null;

-- Completing records the task's goal, area and project at that moment.
create or replace function public.finish_item(item_id uuid, expected_update timestamptz, next_date date)
returns boolean
language plpgsql
set search_path = ''
as $$
declare item public.items;
begin
  update public.items set done_at = clock_timestamp()
  where id = finish_item.item_id and done_at is null and updated_at = expected_update
  returning * into item;
  if not found then return false; end if;

  insert into public.item_completions (user_id, item_id, goal_id, area_id, project_id, completed_at)
  values (item.user_id, item.id, item.goal_id, item.area_id, item.project_id, item.done_at);

  if next_date is not null then
    insert into public.items (
      title, notes, area_id, project_id, goal_id, due_date, due_time, repeat,
      repeat_days, leverage, priority, must, est_min, previous_occurrence_id
    ) values (
      item.title, item.notes, item.area_id, item.project_id, item.goal_id, next_date,
      item.due_time, item.repeat, item.repeat_days, item.leverage, item.priority,
      item.must, item.est_min, item.id
    );
  end if;
  return true;
end;
$$;

-- Undo removes that completion again (the most recent one for the task).
create or replace function public.undo_item_completion(item_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare successor public.items;
begin
  perform 1 from public.items where id = undo_item_completion.item_id and done_at is not null for update;
  if not found then return false; end if;

  select * into successor from public.items where previous_occurrence_id = undo_item_completion.item_id for update;
  if found then
    if successor.done_at is not null or successor.updated_at <> successor.created_at then
      raise exception 'The next occurrence has already been changed.';
    end if;
    delete from public.items where id = successor.id;
  end if;
  update public.items set done_at = null where id = undo_item_completion.item_id;
  delete from public.item_completions
  where id = (
    select c.id from public.item_completions c
    where c.item_id = undo_item_completion.item_id
    order by c.completed_at desc
    limit 1
  );
  return true;
end;
$$;

alter publication supabase_realtime add table public.item_completions;
