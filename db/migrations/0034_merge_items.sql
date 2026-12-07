-- Merge & chunk (Weekly Review step 4 and Organize with Helm).
-- 1. Inbox order: tasks keep the order Ryan drags them into ("My order").
-- 2. merge_items: folds near-duplicate tasks into one, in one transaction.

alter table public.items add column inbox_sort integer;

-- Saves a dragged order: each id gets its place in the list. Only your own open tasks change (RLS).
create function public.reorder_items(ids uuid[])
returns void
language sql
set search_path = ''
as $$
  update public.items i set inbox_sort = o.n
  from unnest(reorder_items.ids) with ordinality as o(id, n)
  where i.id = o.id and i.done_at is null;
$$;
grant execute on function public.reorder_items(uuid[]) to authenticated;

-- A merged task keeps the first task's row. Its title and notes are what Ryan confirmed; estimates add up;
-- links it lacks (area, project, goal, role, milestone, chunk, date) come from the others; attachments
-- move over; the others are deleted. Runs as the caller, so RLS keeps it to your own tasks.
create function public.merge_items(keep_id uuid, merge_ids uuid[], new_title text, new_notes text)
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
grant execute on function public.merge_items(uuid, uuid[], text, text) to authenticated;

-- Moving an attachment to the merged task: the file stays where it is in Storage (still under your own
-- folder), so the row only has to stay inside your folder, not the original task's.
grant update (item_id) on public.item_attachments to authenticated;
alter table public.item_attachments drop constraint if exists item_attachments_check;
alter table public.item_attachments add constraint item_attachments_path_own_folder
  check (path like user_id::text || '/%');
