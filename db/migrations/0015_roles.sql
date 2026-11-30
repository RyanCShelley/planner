-- B7: roles get icons, and tasks and goals can name the role they serve within their area.
-- A new task under a goal takes the goal's role; a role always belongs to the task's (or goal's) area.

alter table public.area_roles add column icon text not null default 'people';

alter table public.items add column role_id uuid references public.area_roles on delete set null;
alter table public.goals add column role_id uuid references public.area_roles on delete set null;
alter table public.item_completions add column role_id uuid references public.area_roles on delete set null;
create index item_completions_role on public.item_completions (user_id, role_id, completed_at);

-- Tasks: take the goal's role when linked to a goal and no role is set; drop a role from another area.
create function public.item_role() returns trigger language plpgsql security invoker
set search_path = public as $$
begin
  if new.role_id is null and new.goal_id is not null
     and (tg_op = 'INSERT' or new.goal_id is distinct from old.goal_id) then
    new.role_id := (select g.role_id from goals g where g.id = new.goal_id);
  end if;
  if new.role_id is not null and not exists (
       select 1 from area_roles r where r.id = new.role_id and r.area_id is not distinct from new.area_id) then
    new.role_id := null;
  end if;
  return new;
end $$;
create trigger item_role before insert or update of goal_id, area_id, role_id on public.items
  for each row execute function public.item_role();

-- Goals: a role from another area is dropped (a project goal moves when its project does).
create function public.goal_role() returns trigger language plpgsql security invoker
set search_path = public as $$
begin
  if new.role_id is not null and not exists (
       select 1 from area_roles r where r.id = new.role_id and r.area_id = new.area_id) then
    new.role_id := null;
  end if;
  return new;
end $$;
create trigger goal_role before insert or update of area_id, role_id on public.goals
  for each row execute function public.goal_role();

-- Completions record the role, and a repeating task's next occurrence keeps it.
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
      title, notes, area_id, project_id, goal_id, role_id, due_date, due_time, repeat,
      repeat_days, leverage, priority, must, est_min, previous_occurrence_id
    ) values (
      item.title, item.notes, item.area_id, item.project_id, item.goal_id, item.role_id, next_date,
      item.due_time, item.repeat, item.repeat_days, item.leverage, item.priority,
      item.must, item.est_min, item.id
    );
  end if;
  return true;
end;
$$;
