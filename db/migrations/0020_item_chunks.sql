-- Chunks: the label Helm gave a group of related project actions ("Physical activities", "Reading").
-- Stored on each task so related ones can be batched together after scheduling.
alter table public.items
  add column chunk text check (char_length(chunk) between 1 and 80);

-- Repeating tasks keep their chunk on the next instance.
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

  insert into public.item_completions (user_id, item_id, goal_id, area_id, project_id, role_id, completed_at)
  values (item.user_id, item.id, item.goal_id, item.area_id, item.project_id, item.role_id, item.done_at);

  if next_date is not null then
    insert into public.items (
      title, notes, area_id, project_id, goal_id, role_id, chunk, due_date, due_time, repeat,
      repeat_days, leverage, priority, must, est_min, previous_occurrence_id
    ) values (
      item.title, item.notes, item.area_id, item.project_id, item.goal_id, item.role_id, item.chunk, next_date,
      item.due_time, item.repeat, item.repeat_days, item.leverage, item.priority,
      item.must, item.est_min, item.id
    );
  end if;
  return true;
end;
$$;
