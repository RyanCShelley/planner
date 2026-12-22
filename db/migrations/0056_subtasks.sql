-- Subtasks (Ryan, 2026-12-22): a task can hold smaller steps, one level deep. A subtask with no date of its own
-- follows its main task's day and shows under it; give it a date and it also shows on that day by itself.
-- Finishing the main task finishes its open subtasks, undo reopens exactly those, and a repeating task starts its
-- next round with the same subtasks, open again. Deleting the main task deletes them.

alter table public.items
  add column parent_id uuid references public.items on delete cascade,
  add constraint items_parent_not_self check (parent_id is distinct from id);
create index items_parent on public.items (parent_id) where parent_id is not null;

-- One level, your own open task. A subtask takes its area and Teamwork mark from the main task and leaves the
-- project, goal, batch and repeat to it, so nothing is counted twice.
create function public.item_subtask_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
declare main public.items;
begin
  if new.parent_id is null then return new; end if;
  select * into main from public.items where id = new.parent_id;
  if not found or main.user_id <> new.user_id then
    raise exception 'main task not found' using errcode = '23503';
  end if;
  if main.parent_id is not null then
    raise exception 'A subtask can''t have subtasks of its own.' using errcode = '22023';
  end if;
  if exists (select 1 from public.items where parent_id = new.id) then
    raise exception 'A task with subtasks can''t become a subtask.' using errcode = '22023';
  end if;
  new.area_id := main.area_id;
  new.work := main.work;
  new.project_id := null;
  new.goal_id := null;
  new.milestone_id := null;
  new.role_id := null;
  new.batch_id := null;
  new.chunk := null;
  new.repeat := 'never';
  new.repeat_days := null;
  new.someday := false;
  return new;
end;
$$;
revoke execute on function public.item_subtask_rules() from public, anon, authenticated;
create trigger item_subtask_rules
  before insert or update of parent_id, area_id, work, project_id, goal_id, milestone_id, role_id, batch_id, chunk, repeat, someday
  on public.items for each row execute function public.item_subtask_rules();

-- A main task's new area or Teamwork mark goes to its subtasks (the rules above copy it).
create function public.item_carry_subtasks()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.items set area_id = new.area_id, work = new.work where parent_id = new.id;
  return null;
end;
$$;
revoke execute on function public.item_carry_subtasks() from public, anon, authenticated;
create trigger item_carry_subtasks
  after update of area_id, work on public.items
  for each row when (new.parent_id is null and (old.area_id, old.work) is distinct from (new.area_id, new.work))
  execute function public.item_carry_subtasks();

create or replace function public.finish_item(item_id uuid, expected_update timestamptz, next_date date)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  item public.items;
  next_id uuid;
begin
  update public.items set done_at = clock_timestamp()
  where id = finish_item.item_id and done_at is null and updated_at = expected_update
  returning * into item;
  if not found then return false; end if;

  insert into public.item_completions (user_id, item_id, goal_id, area_id, project_id, role_id, completed_at)
  values (item.user_id, item.id, item.goal_id, item.area_id, item.project_id, item.role_id, item.done_at);

  -- Its open subtasks are finished with it, at the same moment, so undo knows which ones to reopen. They aren't
  -- logged one by one: finishing the task is one win, not six.
  update public.items set done_at = item.done_at where parent_id = item.id and done_at is null;

  if next_date is not null then
    insert into public.items (
      title, notes, area_id, project_id, goal_id, role_id, chunk, batch_id, work, due_date, due_time, repeat,
      repeat_days, leverage, priority, must, est_min, previous_occurrence_id
    ) values (
      item.title, item.notes, item.area_id, item.project_id, item.goal_id, item.role_id, item.chunk,
      item.batch_id, item.work, next_date,
      item.due_time, item.repeat, item.repeat_days, item.leverage, item.priority,
      item.must, item.est_min, item.id
    ) returning id into next_id;
    insert into public.items (title, notes, parent_id, est_min, created_at)
    select title, notes, next_id, est_min, created_at from public.items where parent_id = item.id order by created_at;
  end if;
  return true;
end;
$$;

create or replace function public.undo_item_completion(item_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  item public.items;
  successor public.items;
begin
  select * into item from public.items where id = undo_item_completion.item_id and done_at is not null for update;
  if not found then return false; end if;
  if exists (select 1 from public.items where id = item.parent_id and done_at is not null) then
    raise exception 'Reopen the main task first.';
  end if;

  select * into successor from public.items where previous_occurrence_id = item.id for update;
  if found then
    if successor.done_at is not null or successor.updated_at <> successor.created_at
       or exists (select 1 from public.items s where s.parent_id = successor.id and s.done_at is not null) then
      raise exception 'The next occurrence has already been changed.';
    end if;
    delete from public.items where id = successor.id;
  end if;
  update public.items set done_at = null where id = item.id;
  delete from public.item_completions
  where id = (
    select c.id from public.item_completions c
    where c.item_id = undo_item_completion.item_id
    order by c.completed_at desc
    limit 1
  );
  update public.items s set done_at = null where s.parent_id = item.id and s.done_at = item.done_at;
  return true;
end;
$$;

-- Merging tasks keeps the subtasks of the ones merged away: they move to the kept task (the rest is 0034's).
create or replace function public.merge_items(keep_id uuid, merge_ids uuid[], new_title text, new_notes text)
returns public.items
language plpgsql
set search_path = ''
as $$
declare
  keep public.items;
  others public.items[];
  o public.items;
  n int;
begin
  if merge_ids is null or cardinality(merge_ids) = 0 or keep_id = any(merge_ids) then
    raise exception 'pick at least one other task to merge' using errcode = '22023';
  end if;
  if new_title is null or char_length(btrim(new_title)) = 0 then
    raise exception 'a merged task needs a title' using errcode = '22023';
  end if;

  select * into keep from public.items where id = keep_id and done_at is null for update;
  if not found then raise exception 'task not found' using errcode = 'P0002'; end if;
  select array_agg(i order by array_position(merge_ids, i.id)) into others
    from public.items i where i.id = any(merge_ids) and i.done_at is null;
  select count(*) into n from unnest(others);
  if n <> cardinality(merge_ids) then raise exception 'task not found' using errcode = 'P0002'; end if;

  foreach o in array others loop
    keep.area_id := coalesce(keep.area_id, o.area_id);
    -- Project and goal travel together (a project's goal belongs to it).
    if keep.project_id is null and keep.goal_id is null then
      keep.project_id := o.project_id;
      keep.goal_id := o.goal_id;
    end if;
    if keep.role_id is null and o.area_id is not distinct from keep.area_id then keep.role_id := o.role_id; end if;
    if keep.milestone_id is null and o.goal_id is not distinct from keep.goal_id then keep.milestone_id := o.milestone_id; end if;
    keep.chunk := coalesce(keep.chunk, o.chunk);
    if keep.due_date is null and keep.block_id is null then
      keep.due_date := o.due_date; keep.due_time := o.due_time; keep.due_window := o.due_window; keep.block_id := o.block_id;
    end if;
    keep.est_min := case when keep.est_min is null and o.est_min is null then null
                         else coalesce(keep.est_min, 0) + coalesce(o.est_min, 0) end;
    keep.must := keep.must or o.must;
    keep.priority := least(keep.priority, o.priority);
    keep.leverage := coalesce(keep.leverage, o.leverage);
    keep.inbox_sort := least(keep.inbox_sort, o.inbox_sort);
  end loop;

  update public.item_attachments set item_id = keep_id where item_id = any(merge_ids);
  update public.items set parent_id = keep_id where parent_id = any(merge_ids) and id <> all(merge_ids);
  delete from public.items where id = any(merge_ids);

  update public.items set
    title = btrim(new_title), notes = nullif(new_notes, ''),
    area_id = keep.area_id, project_id = keep.project_id, goal_id = keep.goal_id, role_id = keep.role_id,
    milestone_id = keep.milestone_id, chunk = keep.chunk,
    due_date = keep.due_date, due_time = keep.due_time, due_window = keep.due_window, block_id = keep.block_id,
    -- A date or slot means it's planned, so it's no longer parked.
    someday = case when keep.due_date is not null or keep.block_id is not null then false else keep.someday end,
    est_min = least(keep.est_min, 1440), must = keep.must, priority = keep.priority, leverage = keep.leverage,
    inbox_sort = keep.inbox_sort,
    attachment_count = (select count(*) from public.item_attachments a where a.item_id = keep_id)
  where id = keep_id
  returning * into keep;
  return keep;
end;
$$;

-- A note can't hold subtasks, so a task that has them stays a task.
create or replace function public.convert_item_to_note(item_id uuid, note_title text, note_body text, note_area uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.items s where s.parent_id = convert_item_to_note.item_id) then
    raise exception 'Remove its subtasks before making it a note.';
  end if;
  delete from public.items where id = item_id and done_at is null;
  if not found then return false; end if;
  insert into public.notes (title, body, area_id) values (note_title, coalesce(note_body, ''), note_area);
  return true;
end;
$$;
