-- One goal per project. A project's Goal box is its goal record, so milestones, the weekly
-- rhythm and "Toward goal" on its tasks all point at one row. Standalone goals stay allowed.

-- Rich text from the project page's Goal and Purpose boxes, as plain text.
create function pg_temp.plain(html text) returns text language sql immutable as $$
  select nullif(btrim(regexp_replace(
    replace(replace(replace(replace(replace(
      regexp_replace(coalesce(html, ''), '<[^>]+>', ' ', 'g'),
      '&nbsp;', ' '), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&amp;', '&'),
    '\s+', ' ', 'g')), '')
$$;

-- 1. A project with several goals keeps its oldest; the rest become standalone goals in the same area.
--    Their tasks keep their goal link.
with ranked as (
  select id, row_number() over (partition by project_id order by created_at, id) as n
  from public.goals where project_id is not null
)
update public.goals g set project_id = null from ranked r where r.id = g.id and r.n > 1;

-- 2. Every project without a goal gets one: the Goal box text, else the project title.
insert into public.goals (user_id, area_id, project_id, goal, purpose, status, start_date, target_date, weekly_target)
select p.user_id, p.area_id, p.id,
       coalesce(pg_temp.plain(p.goal), p.title),
       pg_temp.plain(p.purpose),
       case when p.status = 'done' then 'done' else 'active' end,
       coalesce(p.start_date, (p.created_at at time zone 'America/New_York')::date),
       p.finish_date,
       p.weekly_target
from public.projects p
where not exists (select 1 from public.goals g where g.project_id = p.id);

-- 3. Existing project goals take the project's area, dates and weekly target. The Goal box text wins
--    when it has any (it is what Ryan sees on the project page); a replaced goal title is kept at the
--    end of the purpose, and projects.goal stays as a record.
update public.goals g set
  area_id = p.area_id,
  goal = coalesce(pg_temp.plain(p.goal), g.goal),
  purpose = nullif(concat_ws(E'\n\n',
    coalesce(g.purpose, pg_temp.plain(p.purpose)),
    case when pg_temp.plain(p.goal) is distinct from g.goal and pg_temp.plain(p.goal) is not null then 'Earlier goal: ' || g.goal end), ''),
  start_date = coalesce(p.start_date, g.start_date),
  target_date = p.finish_date,
  weekly_target = coalesce(p.weekly_target, g.weekly_target)
from public.projects p
where g.project_id = p.id;

-- 4. Milestones and week freezes move from the project to its goal.
update public.milestones m set goal_id = g.id, project_id = null
from public.goals g where m.project_id is not null and g.project_id = m.project_id;

delete from public.week_freezes f
using public.goals g, public.week_freezes gf
where f.project_id = g.project_id and gf.goal_id = g.id and gf.week_start = f.week_start;
update public.week_freezes f set goal_id = g.id, project_id = null
from public.goals g where f.project_id is not null and g.project_id = f.project_id;

-- 5. Project tasks (and their completion history) without a goal link to the project's goal.
update public.items i set goal_id = g.id
from public.goals g where i.goal_id is null and i.project_id is not null and g.project_id = i.project_id;
update public.item_completions c set goal_id = g.id
from public.goals g where c.goal_id is null and c.project_id is not null and g.project_id = c.project_id;

-- 6. Milestones, freezes and weekly targets now belong to goals only.
drop index if exists public.milestones_project;
alter table public.milestones drop column project_id;
alter table public.milestones alter column goal_id set not null;
alter table public.week_freezes drop column project_id;
alter table public.week_freezes alter column goal_id set not null;
alter table public.projects drop column weekly_target;

-- 7. At most one goal per project, and the goal goes with its project.
create unique index goals_one_per_project on public.goals (project_id) where project_id is not null;
alter table public.goals drop constraint goals_project_id_fkey;
alter table public.goals add constraint goals_project_id_fkey
  foreign key (project_id) references public.projects on delete cascade;

-- 8. A new project gets its goal straight away, whatever made it.
create function public.project_goal_create() returns trigger language plpgsql security invoker
set search_path = public as $$
begin
  insert into goals (user_id, area_id, project_id, goal, status, start_date, target_date)
  values (new.user_id, new.area_id, new.id, new.title,
          case when new.status = 'done' then 'done' else 'active' end,
          coalesce(new.start_date, (now() at time zone 'America/New_York')::date), new.finish_date);
  return new;
end $$;
create trigger project_goal_create after insert on public.projects
  for each row execute function public.project_goal_create();

-- The goal follows its project's area, dates and status. A goal still named after the project
-- follows a rename.
create function public.project_goal_sync() returns trigger language plpgsql security invoker
set search_path = public as $$
begin
  update goals set
    area_id = new.area_id,
    start_date = coalesce(new.start_date, start_date),
    target_date = new.finish_date,
    status = case when new.status = 'done' then 'done' when status = 'done' then 'active' else status end,
    goal = case when goal = old.title then new.title else goal end
  where project_id = new.id;
  return new;
end $$;
create trigger project_goal_sync after update of area_id, start_date, finish_date, status, title on public.projects
  for each row execute function public.project_goal_sync();

-- A task filed to (or moved into) a project serves the project's goal unless it already serves a
-- standalone goal. Unlinking the goal later is left alone.
create function public.item_project_goal() returns trigger language plpgsql security invoker
set search_path = public as $$
begin
  if new.project_id is not null and (
       new.goal_id is null
       or exists (select 1 from goals g where g.id = new.goal_id and g.project_id is not null and g.project_id <> new.project_id)
     ) then
    new.goal_id := (select g.id from goals g where g.project_id = new.project_id);
  end if;
  return new;
end $$;
create trigger item_project_goal before insert or update of project_id on public.items
  for each row execute function public.item_project_goal();

-- Deleting a project deletes its goal first, so its tasks let go of the goal before the project.
-- (Two cascades onto the same new task row otherwise trip the goal foreign key check.)
create function public.project_goal_delete() returns trigger language plpgsql security invoker
set search_path = public as $$
begin
  delete from goals where project_id = old.id;
  return old;
end $$;
create trigger project_goal_delete before delete on public.projects
  for each row execute function public.project_goal_delete();
