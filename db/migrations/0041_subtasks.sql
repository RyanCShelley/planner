-- Stacked tasks (Loom, 2026-12-07): drop a task onto another and it becomes a subtask of that main task,
-- so related tasks can be done in one slot. One level only. A subtask follows its main task's schedule
-- (day, time, slot, window, Someday), finishing the main task finishes its open subtasks, and undoing
-- that reopens them. Moving a subtask on its own unstacks it (the app sends parent_id = null with the move).
-- Deleting the main task leaves its subtasks as ordinary tasks where they were.

alter table public.items
  add column parent_id uuid references public.items on delete set null,
  add constraint items_parent_not_self check (parent_id is distinct from id);
create index items_parent on public.items (parent_id) where parent_id is not null;

-- Stacking: one level deep, your own open main task, and the subtask takes the main task's schedule.
create function public.items_stack_under()
returns trigger
language plpgsql
set search_path = ''
as $$
declare main public.items;
begin
  if new.parent_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.parent_id is not distinct from old.parent_id then return new; end if;
  select * into main from public.items where id = new.parent_id;
  if not found or main.user_id <> new.user_id then
    raise exception 'main task not found' using errcode = '23503';
  end if;
  if main.parent_id is not null then
    raise exception 'a subtask can''t have subtasks of its own' using errcode = '22023';
  end if;
  if exists (select 1 from public.items where parent_id = new.id) then
    raise exception 'a task with subtasks can''t become a subtask' using errcode = '22023';
  end if;
  new.due_date := main.due_date;
  new.due_time := main.due_time;
  new.due_window := main.due_window;
  new.block_id := main.block_id;
  new.someday := main.someday;
  return new;
end;
$$;

create trigger items_stack_under
  before insert or update of parent_id on public.items
  for each row execute function public.items_stack_under();

-- A main task's moves carry its open subtasks with it.
create function public.items_carry_subtasks()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.items s
     set due_date = new.due_date, due_time = new.due_time, due_window = new.due_window,
         block_id = new.block_id, someday = new.someday
   where s.parent_id = new.id and s.done_at is null
     and (s.due_date, s.due_time, s.due_window, s.block_id, s.someday)
         is distinct from (new.due_date, new.due_time, new.due_window, new.block_id, new.someday);
  return null;
end;
$$;

create trigger items_carry_subtasks
  after update of due_date, due_time, due_window, block_id, someday on public.items
  for each row when (new.parent_id is null)
  execute function public.items_carry_subtasks();

-- Finishing a main task finishes its open subtasks (each logged as a completion); undoing it reopens
-- the ones it finished, and only those.
create function public.items_finish_subtasks()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.done_at is null and new.done_at is not null then
    with done as (
      update public.items s set done_at = new.done_at
       where s.parent_id = new.id and s.done_at is null
      returning s.*
    )
    insert into public.item_completions (user_id, item_id, goal_id, area_id, project_id, role_id, completed_at)
    select user_id, id, goal_id, area_id, project_id, role_id, done_at from done;
  elsif old.done_at is not null and new.done_at is null then
    delete from public.item_completions c
     using public.items s
     where s.parent_id = new.id and s.done_at = old.done_at and c.item_id = s.id and c.completed_at = old.done_at;
    update public.items s set done_at = null where s.parent_id = new.id and s.done_at = old.done_at;
  end if;
  return null;
end;
$$;

create trigger items_finish_subtasks
  after update of done_at on public.items
  for each row when (new.parent_id is null and old.done_at is distinct from new.done_at)
  execute function public.items_finish_subtasks();
