alter table public.items
  add column previous_occurrence_id uuid unique references public.items on delete set null;

create function public.finish_item(item_id uuid, expected_update timestamptz, next_date date)
returns boolean
language plpgsql
set search_path = ''
as $$
declare item public.items;
begin
  update public.items set done_at = clock_timestamp()
  where id = item_id and done_at is null and updated_at = expected_update
  returning * into item;
  if not found then return false; end if;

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

create function public.undo_item_completion(item_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare successor public.items;
begin
  perform 1 from public.items where id = item_id and done_at is not null for update;
  if not found then return false; end if;

  select * into successor from public.items where previous_occurrence_id = item_id for update;
  if found then
    if successor.done_at is not null or successor.updated_at <> successor.created_at then
      raise exception 'The next occurrence has already been changed.';
    end if;
    delete from public.items where id = successor.id;
  end if;
  update public.items set done_at = null where id = item_id;
  return true;
end;
$$;

create function public.convert_item_to_note(item_id uuid, note_title text, note_body text, note_area uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  delete from public.items where id = item_id and done_at is null;
  if not found then return false; end if;
  insert into public.notes (title, body, area_id) values (note_title, coalesce(note_body, ''), note_area);
  return true;
end;
$$;

revoke execute on function public.finish_item(uuid, timestamptz, date),
  public.undo_item_completion(uuid), public.convert_item_to_note(uuid, text, text, uuid) from public, anon;
grant execute on function public.finish_item(uuid, timestamptz, date),
  public.undo_item_completion(uuid), public.convert_item_to_note(uuid, text, text, uuid) to authenticated;
