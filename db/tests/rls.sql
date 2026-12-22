-- Database checks, run after migrations (scripts/test-db.sh, and in CI on real Supabase).
-- Every check raises an exception on failure, so psql -v ON_ERROR_STOP=1 fails the run.
\set ON_ERROR_STOP 1
begin;

-- Sign-up is invite only: an email that isn't on the list can't create an account.
do $$
begin
  begin
    insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c0', 'stranger@elsewhere.com');
    raise exception 'an uninvited email created an account';
  exception when insufficient_privilege then null;
  end;
end $$;
insert into private.signup_allowlist (entry) values ('new@test'), ('@invited.test');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'Anyone@Invited.test');

-- A user who existed before migrations (like Ryan) and one created after.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b0', 'new@test') on conflict do nothing;

do $$
declare n int;
begin
  -- 1. Every user has exactly the five seeded areas.
  select count(*) into n from public.areas where user_id = '00000000-0000-0000-0000-0000000000a0';
  if n <> 5 then raise exception 'pre-existing user has % areas, expected 5', n; end if;
  select count(*) into n from public.areas where user_id = '00000000-0000-0000-0000-0000000000b0';
  if n <> 5 then raise exception 'new user has % areas, expected 5', n; end if;
end $$;

-- 2. As a signed-in user: can read, add, change and complete own items.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);

do $$
begin
  perform private.dispatch_reminders();
  raise exception 'a signed-in user can trigger the reminder dispatcher';
exception when insufficient_privilege then null;
end $$;

do $$
begin
  perform 1 from private.signup_allowlist;
  raise exception 'a signed-in user can read the sign-up allowlist';
exception when insufficient_privilege then null;
end $$;

do $$
declare n int; fam uuid; iid uuid;
begin
  select count(*) into n from public.areas;
  if n <> 5 then raise exception 'user A sees % areas, expected only their own 5', n; end if;

  insert into public.items (title) values ('Feed the chickens') returning id into iid;
  select id into fam from public.areas where name = 'Family';
  update public.items set area_id = fam where id = iid;
  select count(*) into n from public.items where area_id = fam and done_at is null;
  if n <> 1 then raise exception 'item not found under its area after update'; end if;

  update public.items set done_at = now() where id = iid;
  update public.items set done_at = null where id = iid;
  select count(*) into n from public.items where id = iid and done_at is null;
  if n <> 1 then raise exception 'reopen failed'; end if;

  insert into public.blocks (date, name) values (current_date, 'Focus');
  insert into public.areas (name) values ('Side project');
end $$;

-- A task put in a slot takes the slot's day (its own time cleared); moving the slot carries it along.
do $$
declare bid uuid; iid uuid; r record;
begin
  insert into public.blocks (date, name, start_time, length_min) values (current_date + 3, 'Deep work', '10:00', 60) returning id into bid;
  insert into public.items (title, due_date, due_time) values ('Write the outline', current_date, '08:00') returning id into iid;
  update public.items set block_id = bid where id = iid;
  select due_date, due_time, someday into r from public.items where id = iid;
  if r.due_date <> current_date + 3 or r.due_time is not null then
    raise exception 'task in a slot did not take the slot''s day: %', r;
  end if;
  update public.blocks set date = current_date + 5 where id = bid;
  select due_date into r from public.items where id = iid;
  if r.due_date <> current_date + 5 then raise exception 'task did not move with its slot: %', r.due_date; end if;
end $$;

reset role;
create function pg_temp.reject_test_successor() returns trigger language plpgsql as $$
begin
  if new.previous_occurrence_id is not null and new.due_date = 'infinity' then
    raise exception 'test successor failure';
  end if;
  return new;
end $$;
create trigger reject_test_successor before insert on public.items
for each row execute function pg_temp.reject_test_successor();
set local role authenticated;
-- Time, recurrence, Undo and conversion preserve data together.
do $$
declare
  task_id uuid;
  task_version timestamptz;
begin
  insert into public.items (title, due_date, due_time, repeat, est_min, chunk)
    values ('Timed repeat', '2026-11-29', '14:15', 'daily', 45, 'Physical activity')
    returning id, updated_at into task_id, task_version;

  begin
    perform public.finish_item(task_id, task_version, 'infinity');
    raise exception 'Expected successor insert to fail';
  exception when raise_exception then
    if sqlerrm <> 'test successor failure' then
      raise;
    end if;
  end;

  if not public.finish_item(task_id, task_version, '2026-11-30') then
    raise exception 'Completion did not succeed';
  end if;
  if (select count(*) from public.items where previous_occurrence_id = task_id and due_time = '14:15' and est_min = 45 and chunk = 'Physical activity') <> 1 then
    raise exception 'Successor lost scheduling data';
  end if;
  if public.finish_item(task_id, task_version, '2026-11-30') then
    raise exception 'Completion succeeded twice';
  end if;
  if not public.undo_item_completion(task_id) then
    raise exception 'Undo could not reopen the task';
  end if;
  if exists (select 1 from public.items where previous_occurrence_id = task_id)
     or exists (select 1 from public.items where id = task_id and done_at is not null) then
    raise exception 'Undo did not restore the original task';
  end if;

  begin
    perform public.convert_item_to_note(task_id, null, 'Body', null);
    raise exception 'Expected note insert to fail';
  exception when not_null_violation then null;
  end;
  if not exists (select 1 from public.items where id = task_id) then
    raise exception 'A failed note conversion deleted the task';
  end if;
  if not public.convert_item_to_note(task_id, 'Converted note', 'Body', null) then
    raise exception 'Task conversion failed';
  end if;
  if exists (select 1 from public.items where id = task_id)
     or not exists (select 1 from public.notes where title = 'Converted note' and body = 'Body') then
    raise exception 'A successful conversion did not replace the task';
  end if;
end $$;

-- 2b. A project schedule puts blocks on the board once per day, and only once.
do $$
declare n int; fld uuid; pid uuid; rid uuid; gid uuid;
begin
  select id into fld from public.areas where name = 'Field & Function';
  insert into public.projects (area_id, title) values (fld, 'Thesis') returning id into pid;
  -- The project's goal is made with it.
  update public.goals set goal = 'Submit chapter 3', target_date = '2027-01-15' where project_id = pid returning id into gid;
  insert into public.captures (project_id, kind, text) values (pid, 'communication', 'Email my advisor');
  -- Mon, Wed, Fri mornings. 2026-11-23 is a Monday, so 14 days hold 6 of them.
  insert into public.schedule_rules (project_id, name, days, part_of_day, length_min)
    values (pid, 'Writing', '{1,3,5}', 'morning', 90) returning id into rid;

  n := public.fill_rule_blocks('2026-11-23', 14);
  if n <> 6 then raise exception 'schedule made % blocks, expected 6', n; end if;
  select count(*) into n from public.blocks where rule_id = rid and name = 'Thesis' and area_id = fld and length_min = 90;
  if n <> 6 then raise exception 'schedule blocks have the wrong name, area or length'; end if;

  n := public.fill_rule_blocks('2026-11-23', 14);
  if n <> 0 then raise exception 'second fill made % more blocks, expected 0', n; end if;

  -- A block Ryan deletes stays deleted.
  delete from public.blocks where id = (select id from public.blocks where rule_id = rid order by date limit 1);
  n := public.fill_rule_blocks('2026-11-23', 14);
  if n <> 0 then raise exception 'a deleted schedule block came back'; end if;

  -- A day later, only the new day is added (2026-12-07 is a Monday).
  n := public.fill_rule_blocks('2026-11-24', 14);
  if n <> 1 then raise exception 'next day fill made % blocks, expected 1', n; end if;

  -- Paused projects get no new blocks.
  update public.projects set status = 'paused' where id = pid;
  n := public.fill_rule_blocks('2026-11-30', 14);
  if n <> 0 then raise exception 'paused project got % blocks', n; end if;
  update public.projects set status = 'active' where id = pid;

  -- Removing the schedule removes its blocks.
  delete from public.schedule_rules where id = rid;
  select count(*) into n from public.blocks where project_id = pid;
  if n <> 0 then raise exception 'removing a schedule left % blocks', n; end if;

  -- Re-add for the other-user check below.
  insert into public.schedule_rules (project_id, name, days) values (pid, 'Reading', '{2}');
end $$;

-- 2c. Area Focus: one current focus per area; starting a new one keeps the old as history.
do $$
declare n int; fam uuid; f1 uuid;
begin
  select id into fam from public.areas where name = 'Family';
  update public.areas set context = '<p>Five kids, one farm.</p>' where id = fam;
  insert into public.area_focuses (area_id, body) values (fam, '<p>Evenings with the kids</p>') returning id into f1;
  insert into public.focus_notes (focus_id, body) values (f1, 'Good week');
  begin
    insert into public.area_focuses (area_id, body) values (fam, '<p>second current</p>');
    raise exception 'an area got two current focuses';
  exception when unique_violation then null; -- expected
  end;
  update public.area_focuses set ended_on = current_date where id = f1;
  insert into public.area_focuses (area_id, body) values (fam, '<p>Family dinners</p>');
  select count(*) into n from public.area_focuses where area_id = fam;
  if n <> 2 then raise exception 'focus history has % entries, expected 2', n; end if;
end $$;

-- 2d. Completions log: completing records one row, Undo removes it, repeats keep their history.
do $$
declare n int; g uuid; task public.items; next_task public.items;
begin
  insert into public.goals (area_id, goal) select id, 'Pray daily' from public.areas where name = 'Faith' returning id into g;
  insert into public.items (title, goal_id, due_date, repeat) values ('Morning prayer', g, '2026-11-23', 'daily') returning * into task;
  if not public.finish_item(task.id, task.updated_at, '2026-11-24') then raise exception 'finish_item failed'; end if;
  select count(*) into n from public.item_completions where goal_id = g;
  if n <> 1 then raise exception 'completing logged % rows, expected 1', n; end if;

  if not public.undo_item_completion(task.id) then raise exception 'undo failed'; end if;
  select count(*) into n from public.item_completions where goal_id = g;
  if n <> 0 then raise exception 'undo left % completions', n; end if;

  select * into task from public.items where id = task.id;
  perform public.finish_item(task.id, task.updated_at, '2026-11-24');
  select * into next_task from public.items where previous_occurrence_id = task.id;
  perform public.finish_item(next_task.id, next_task.updated_at, '2026-11-25');
  select count(*) into n from public.item_completions where goal_id = g;
  if n <> 2 then raise exception 'two completions of a series logged %', n; end if;

  delete from public.items where id = next_task.id;
  select count(*) into n from public.item_completions where goal_id = g;
  if n <> 2 then raise exception 'deleting a task dropped its history (% left)', n; end if;
end $$;

-- 2e. Pacing: goals get a start date; milestones and week freezes belong to a goal.
do $$
declare g public.goals;
begin
  insert into public.goals (area_id, goal) select id, 'Write the book' from public.areas where name = 'Field & Function' returning * into g;
  if g.start_date is null then raise exception 'goal has no start date'; end if;
  if g.weekly_target is not null then raise exception 'weekly target should start off'; end if;
  insert into public.milestones (goal_id, title, sort) values (g.id, 'Chapter one', 0);
  begin
    insert into public.milestones (title) values ('no owner');
    raise exception 'a milestone was saved without a goal';
  exception when not_null_violation then null;
  end;
  insert into public.week_freezes (goal_id, week_start) values (g.id, '2026-11-23');
  begin
    insert into public.week_freezes (goal_id, week_start) values (g.id, '2026-11-24');
    raise exception 'a freeze was accepted on a Tuesday';
  exception when check_violation then null; -- expected: weeks start on Monday
  end;
  begin
    insert into public.week_freezes (goal_id, week_start) values (g.id, '2026-11-23');
    raise exception 'the same week was frozen twice';
  exception when unique_violation then null;
  end;
end $$;

-- 2f. One goal per project: made with the project, follows it, and its tasks serve it.
do $$
declare p public.projects; g public.goals; standalone uuid; task public.items; n int; fam uuid;
begin
  select id into fam from public.areas where name = 'Family';
  insert into public.projects (area_id, title, start_date, finish_date) values (fam, 'New project', '2026-11-01', '2027-01-31') returning * into p;
  select * into g from public.goals where project_id = p.id;
  if g.id is null then raise exception 'a new project got no goal'; end if;
  if g.goal <> 'New project' or g.target_date <> '2027-01-31' or g.start_date <> '2026-11-01' then
    raise exception 'project goal did not start from the project: % % %', g.goal, g.start_date, g.target_date;
  end if;
  begin
    insert into public.goals (area_id, project_id, goal) values (fam, p.id, 'second');
    raise exception 'a project got two goals';
  exception when unique_violation then null;
  end;

  -- Renaming the project renames a goal still named after it; dates, area and status follow.
  update public.projects set title = 'Build the treehouse', finish_date = '2027-03-01', status = 'done' where id = p.id;
  select * into g from public.goals where project_id = p.id;
  if g.goal <> 'Build the treehouse' or g.target_date <> '2027-03-01' or g.status <> 'done' then
    raise exception 'project goal did not follow the project: % % %', g.goal, g.target_date, g.status;
  end if;
  update public.goals set goal = 'A treehouse the kids use all summer' where id = g.id;
  update public.projects set title = 'Treehouse', status = 'active' where id = p.id;
  select * into g from public.goals where project_id = p.id;
  if g.goal <> 'A treehouse the kids use all summer' or g.status <> 'active' then raise exception 'a renamed goal was overwritten'; end if;

  -- Tasks filed to the project serve its goal; a standalone goal is left alone.
  insert into public.items (title, project_id, area_id) values ('Buy wood', p.id, fam) returning * into task;
  if task.goal_id is distinct from g.id then raise exception 'a project task did not link to the project goal'; end if;
  insert into public.goals (area_id, goal) values (fam, 'Teach the kids carpentry') returning id into standalone;
  insert into public.items (title, project_id, area_id, goal_id) values ('Teach sawing', p.id, fam, standalone) returning * into task;
  if task.goal_id <> standalone then raise exception 'a standalone goal link was replaced'; end if;
  insert into public.items (title, area_id) values ('Sand boards', fam) returning * into task;
  update public.items set project_id = p.id where id = task.id returning * into task;
  if task.goal_id is distinct from g.id then raise exception 'moving a task into a project did not link its goal'; end if;

  -- The goal goes with its project; its tasks stay.
  delete from public.projects where id = p.id;
  select count(*) into n from public.goals where id = g.id;
  if n <> 0 then raise exception 'deleting a project left its goal'; end if;
  select count(*) into n from public.items where title in ('Buy wood', 'Sand boards');
  if n <> 2 then raise exception 'deleting a project removed its tasks'; end if;
end $$;

-- 2g. Roles: tasks and goals name a role within their area; tasks under a goal start with its role.
do $$
declare fam uuid; faith uuid; dad uuid; elder uuid; g uuid; task public.items; c public.item_completions;
begin
  select id into fam from public.areas where name = 'Family';
  select id into faith from public.areas where name = 'Faith';
  insert into public.area_roles (area_id, name) values (fam, 'Dad') returning id into dad;
  insert into public.area_roles (area_id, name, icon) values (faith, 'Elder', 'shield') returning id into elder;
  if (select icon from public.area_roles where id = dad) <> 'people' then raise exception 'a role has no default icon'; end if;

  insert into public.goals (area_id, goal, role_id) values (fam, 'Teach the kids to fish', dad) returning id into g;
  insert into public.items (title, area_id, goal_id) values ('Buy rods', fam, g) returning * into task;
  if task.role_id is distinct from dad then raise exception 'a task under a goal did not take its role'; end if;
  insert into public.items (title, area_id, goal_id, role_id) values ('Pray for the kids', fam, g, null) returning * into task;
  update public.items set role_id = null where id = task.id returning * into task;
  if task.role_id is not null then raise exception 'clearing a role was undone'; end if;

  -- A role from another area never sticks.
  insert into public.items (title, area_id, role_id) values ('Shepherd visit', fam, elder) returning * into task;
  if task.role_id is not null then raise exception 'a task took a role from another area'; end if;
  insert into public.items (title, area_id, role_id) values ('Fix the swing', fam, dad) returning * into task;
  update public.items set area_id = faith where id = task.id returning * into task;
  if task.role_id is not null then raise exception 'moving a task to another area kept its old role'; end if;
  update public.goals set role_id = elder where id = g;
  if (select role_id from public.goals where id = g) is not null then raise exception 'a goal took a role from another area'; end if;

  -- Completing records the role, and the next occurrence keeps it.
  insert into public.items (title, area_id, role_id, due_date, repeat) values ('Bedtime story', fam, dad, '2026-11-23', 'daily') returning * into task;
  perform public.finish_item(task.id, task.updated_at, '2026-11-24');
  select * into c from public.item_completions where item_id = task.id;
  if c.role_id is distinct from dad then raise exception 'a completion did not record the role'; end if;
  if (select role_id from public.items where previous_occurrence_id = task.id) is distinct from dad then
    raise exception 'the next occurrence lost its role';
  end if;

  -- Removing a role leaves the tasks, without a role.
  delete from public.area_roles where id = dad;
  if exists (select 1 from public.items where role_id = dad) then raise exception 'a removed role stayed on tasks'; end if;
end $$;

-- 2h. Today's three: at most three picks a day, each in its own place.
do $$
declare d date := '2026-11-30'; a uuid; b uuid; c uuid; x uuid;
begin
  insert into public.items (title, due_date, picked_for, pick_rank) values ('First', d, d, 1) returning id into a;
  insert into public.items (title, due_date, picked_for, pick_rank) values ('Second', d, d, 2) returning id into b;
  insert into public.items (title, due_date, picked_for, pick_rank) values ('Third', d, d, 3) returning id into c;
  begin
    insert into public.items (title, due_date, picked_for, pick_rank) values ('Fourth', d, d, 4);
    raise exception 'a fourth pick was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.items (title, due_date, picked_for, pick_rank) values ('Same place', d, d, 2);
    raise exception 'two picks took the same place';
  exception when unique_violation then null;
  end;
  begin
    insert into public.items (title, picked_for) values ('Half a pick', d);
    raise exception 'a pick without a place was accepted';
  exception when check_violation then null;
  end;
  -- The same place is free again the next day, and settings start from the defaults.
  insert into public.items (title, due_date, picked_for, pick_rank) values ('Tomorrow first', d + 1, d + 1, 1) returning id into x;
  insert into public.user_settings default values;
  if (select morning_time from public.user_settings) <> '07:30' or (select evening_time from public.user_settings) <> '16:00' then
    raise exception 'prompt times did not default to 7:30 and 16:00 (End the day, 0045)';
  end if;
  delete from public.items where id in (a, b, c, x);
end $$;

-- 2i. Idle goals: when each goal last had a completed action, and Keep restarts the clock.
do $$
declare fam uuid; g uuid; t public.items; last timestamptz;
begin
  select id into fam from public.areas limit 1;
  insert into public.goals (area_id, goal) values (fam, 'Idle check') returning id into g;
  if exists (select 1 from public.goal_last_activity where goal_id = g) then raise exception 'a new goal had activity'; end if;
  insert into public.items (title, area_id, goal_id) values ('Idle task', fam, g) returning * into t;
  perform public.finish_item(t.id, t.updated_at, null);
  select last_done_at into last from public.goal_last_activity where goal_id = g;
  if last is null then raise exception 'a completion did not show as goal activity'; end if;
  update public.goals set idle_kept_at = now() where id = g;
  if (select idle_kept_at from public.goals where id = g) is null then raise exception 'Keep was not saved'; end if;
end $$;

-- 3. Another user sees none of it and cannot write into it.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.items;
  if n <> 0 then raise exception 'user B can see % of user A''s items', n; end if;
  n := public.fill_rule_blocks('2026-11-23', 14);
  if n <> 0 then raise exception 'user B''s fill made % blocks from user A''s schedule', n; end if;
  select count(*) into n from public.projects;
  if n <> 0 then raise exception 'user B can see user A''s projects'; end if;
  select count(*) into n from public.captures;
  if n <> 0 then raise exception 'user B can see user A''s captures'; end if;
  select count(*) into n from public.area_focuses;
  if n <> 0 then raise exception 'user B can see user A''s focus'; end if;
  select count(*) into n from public.focus_notes;
  if n <> 0 then raise exception 'user B can see user A''s focus notes'; end if;
  select count(*) into n from public.item_completions;
  if n <> 0 then raise exception 'user B can see user A''s completions'; end if;
  select count(*) into n from public.goal_last_activity;
  if n <> 0 then raise exception 'user B can see user A''s goal activity'; end if;
  select count(*) into n from public.milestones;
  if n <> 0 then raise exception 'user B can see user A''s milestones'; end if;
  select count(*) into n from public.week_freezes;
  if n <> 0 then raise exception 'user B can see user A''s week freezes'; end if;
  update public.areas set name = 'hacked' where user_id = '00000000-0000-0000-0000-0000000000a0';
  select count(*) into n from public.areas where name = 'hacked';
  if n <> 0 then raise exception 'user B changed user A''s area'; end if;
  begin
    insert into public.items (title, user_id) values ('x', '00000000-0000-0000-0000-0000000000a0');
    raise exception 'user B inserted a row as user A';
  exception when insufficient_privilege then null; -- expected: blocked by RLS
  end;
end $$;

-- 4. Signed-out visitors get nothing.
reset role;
set local role anon;
do $$
declare n int;
begin
  begin
    select count(*) into n from public.items;
    if n <> 0 then raise exception 'anon can read items'; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

-- Dispatch is service-only, scoped to each user's open tasks and leased per device.
reset role;
insert into public.items (user_id, title, due_date, due_time) values
  ('00000000-0000-0000-0000-0000000000a0', 'Due now', '2026-11-29', '14:15'),
  ('00000000-0000-0000-0000-0000000000a0', 'Due later', '2026-11-29', '14:30'),
  ('00000000-0000-0000-0000-0000000000b0', 'No device', '2026-11-29', '14:15');
with g as (
  insert into public.goals (user_id, area_id, goal)
  select user_id, id, 'Run a 10K' from public.areas where user_id = '00000000-0000-0000-0000-0000000000a0' limit 1
  returning id, user_id
)
insert into public.items (user_id, title, due_date, due_time, goal_id)
select user_id, 'Toward goal', '2026-11-29', '14:10', id from g;
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('00000000-0000-0000-0000-0000000000a0', 'https://fcm.googleapis.com/sample', 'key', 'auth');
set local role authenticated;
do $$
begin
  perform public.claim_task_reminders('2026-11-29 14:16');
  raise exception 'Authenticated users could claim scheduled reminders';
exception when insufficient_privilege then null;
end $$;
set local role service_role;
do $$
begin
  create temp table claimed on commit drop as select * from public.claim_task_reminders('2026-11-29 14:16');
  if (select count(*) from claimed where title = 'Due now' and goal_title is null) <> 1 then
    raise exception 'Expected a due task with a registered device';
  end if;
  if (select count(*) from claimed where title = 'Toward goal' and goal_title = 'Run a 10K') <> 1 then
    raise exception 'Expected the reminder to carry the goal title';
  end if;
  if exists (select 1 from public.claim_task_reminders('2026-11-29 14:16')) then
    raise exception 'Scheduler claimed the same notification twice';
  end if;
end $$;
reset role;

-- Daily prompts: due once per device per day at the set time, service-only, with the pick counts.
-- (2026-11-29 is a Sunday; the Sunday needs check-in is off here and tested on its own below.)
insert into public.user_settings (user_id, needs_push, evening_time) values ('00000000-0000-0000-0000-0000000000a0', false, '20:30')
  on conflict (user_id) do update set needs_push = false, evening_time = '20:30';
insert into public.items (user_id, title, due_date, picked_for, pick_rank, done_at) values
  ('00000000-0000-0000-0000-0000000000a0', 'Pick one', '2026-11-29', '2026-11-29', 1, now()),
  ('00000000-0000-0000-0000-0000000000a0', 'Pick two', '2026-11-29', '2026-11-29', 2, null);
set local role authenticated;
do $$
begin
  perform public.claim_daily_prompts('2026-11-29 20:35');
  raise exception 'Authenticated users could claim daily prompts';
exception when insufficient_privilege then null;
end $$;
set local role service_role;
do $$
declare p record;
begin
  if exists (select 1 from public.claim_daily_prompts('2026-11-29 20:00')) then
    raise exception 'A prompt was claimed before its time';
  end if;
  select * into p from public.claim_daily_prompts('2026-11-29 20:35');
  if p.kind is distinct from 'evening' or p.picks <> 2 or p.picks_done <> 1 then
    raise exception 'Expected the evening prompt with 1 of 2 picks done, got % % %', p.kind, p.picks, p.picks_done;
  end if;
  if exists (select 1 from public.claim_daily_prompts('2026-11-29 20:40')) then
    raise exception 'The evening prompt was claimed twice';
  end if;
end $$;
reset role;
update public.user_settings set daily_prompts = false where user_id = '00000000-0000-0000-0000-0000000000a0';
set local role service_role;
do $$
begin
  if exists (select 1 from public.claim_daily_prompts('2026-11-30 07:35')) then
    raise exception 'A prompt went out with prompts switched off';
  end if;
end $$;
reset role;

-- Sunday needs check-in: 8 PM Sundays only, names the least-fed need, skipped when every need was fed
-- in the last two weeks, and has its own off switch (morning/evening prompts are off here).
update public.user_settings set needs_push = true where user_id = '00000000-0000-0000-0000-0000000000a0';
set local role service_role;
do $$
declare p record;
begin
  if exists (select 1 from public.claim_daily_prompts('2026-12-07 20:10')) then
    raise exception 'The needs check-in went out on a Monday';
  end if;
  select * into p from public.claim_daily_prompts('2026-12-06 20:10');
  if p.kind is distinct from 'needs' or p.need is distinct from 'certainty' or p.need_days is not null then
    raise exception 'Expected a needs check-in for never-fed Certainty, got % % %', p.kind, p.need, p.need_days;
  end if;
  if exists (select 1 from public.claim_daily_prompts('2026-12-06 20:15')) then
    raise exception 'The needs check-in was claimed twice';
  end if;
end $$;
reset role;
insert into public.wins (user_id, kind, ref_key, title, need, celebrated_at)
select '00000000-0000-0000-0000-0000000000a0', 'milestone', 'needs-' || n, 'Fed', n,
       now() - case when n = 'growth' then interval '20 days' else interval '2 days' end
from unnest(array['certainty', 'variety', 'significance', 'connection', 'growth', 'contribution']) n;
set local role service_role;
do $$
declare p record;
begin
  select * into p from public.claim_daily_prompts('2026-12-13 20:10');
  if p.need is distinct from 'growth' or p.need_days <> 20 then
    raise exception 'Expected Growth quiet for 20 days, got % %', p.need, p.need_days;
  end if;
end $$;
reset role;
update public.wins set celebrated_at = now() where ref_key = 'needs-growth';
set local role service_role;
do $$ begin
  if exists (select 1 from public.claim_daily_prompts('2026-12-20 20:10')) then
    raise exception 'A needs check-in went out though every need was fed this fortnight';
  end if;
end $$;
reset role;
update public.wins set celebrated_at = now() - interval '30 days' where ref_key = 'needs-variety';
update public.user_settings set needs_push = false where user_id = '00000000-0000-0000-0000-0000000000a0';
set local role service_role;
do $$ begin
  if exists (select 1 from public.claim_daily_prompts('2026-12-27 20:10')) then
    raise exception 'A needs check-in went out with it switched off';
  end if;
end $$;
reset role;
delete from public.wins where ref_key like 'needs-%';

-- Triage feedback: a user writes and reads only their own decisions.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
insert into public.triage_feedback (title, suggested, chosen, edited)
values ('Email church music people', '{"type":"task","area":"General"}', '{"type":"task","area":"Faith"}', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.triage_feedback;
  if n <> 0 then raise exception 'another user can read % triage feedback rows', n; end if;
  begin
    insert into public.triage_feedback (user_id, title, suggested, chosen, edited)
    values ('00000000-0000-0000-0000-0000000000a0', 'x', '{}', '{}', false);
    raise exception 'a user wrote triage feedback for someone else';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Processing profile: own rows only, and a version holds at most 40 rules.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
insert into public.triage_profiles (version, rules) values (1, '["Church music emails → task · Faith · 15 min"]');
do $$
begin
  if (select status from public.triage_profiles where version = 1) <> 'draft' then
    raise exception 'a new profile version is not a draft';
  end if;
  begin
    insert into public.triage_profiles (version, rules) values (1, '[]');
    raise exception 'two profile versions share a number';
  exception when unique_violation then null;
  end;
  begin
    insert into public.triage_profiles (version, rules) values (2, (select jsonb_agg(g) from generate_series(1, 41) g));
    raise exception 'a profile took more than 40 rules';
  exception when check_violation then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.triage_profiles;
  if n <> 0 then raise exception 'another user can read % profile rows', n; end if;
  update public.triage_profiles set status = 'approved';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'another user approved someone else''s profile'; end if;
end $$;
reset role;

-- Helm instructions and context: own rows only, one instructions row each, docs capped at 20,000 characters.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
insert into public.helm_context (kind, body) values ('instructions', 'Sunday is for Faith and Family.');
insert into public.helm_context (kind, title, body) values ('doc', 'Life plan', 'Faith first.');
do $$
begin
  begin
    insert into public.helm_context (kind, body) values ('instructions', 'second');
    raise exception 'a user got two instruction rows';
  exception when unique_violation then null;
  end;
  begin
    insert into public.helm_context (kind, title, body) values ('doc', 'big', repeat('x', 20001));
    raise exception 'a context doc went over 20,000 characters';
  exception when check_violation then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.helm_context;
  if n <> 0 then raise exception 'another user can read % context rows', n; end if;
  delete from public.helm_context;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'another user deleted someone else''s context'; end if;
end $$;
reset role;

-- Disciplines: own rows only; a check-in can't point at someone else's discipline; one check per day;
-- a role from another area never sticks.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare fam uuid; faith uuid; dad uuid; d public.disciplines;
begin
  select id into fam from public.areas where name = 'Family';
  select id into faith from public.areas where name = 'Faith';
  insert into public.area_roles (area_id, name) values (fam, 'Coach') returning id into dad;
  insert into public.disciplines (area_id, role_id, name, cadence, days) values (faith, dad, 'Scripture', 'days', '{0,2,4}') returning * into d;
  if d.role_id is not null then raise exception 'a discipline took a role from another area'; end if;
  insert into public.discipline_checks (discipline_id, day) values (d.id, '2026-11-30');
  perform set_config('test.discipline', d.id::text, true);
  begin
    insert into public.discipline_checks (discipline_id, day, status) values (d.id, '2026-11-30', 'excused');
    raise exception 'a discipline was checked twice on one day';
  exception when unique_violation then null;
  end;
  begin
    insert into public.disciplines (name, cadence) values ('Workout', 'weekly');
    raise exception 'a times-a-week discipline was saved without a count';
  exception when check_violation then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int; other uuid;
begin
  select count(*) into n from public.disciplines;
  if n <> 0 then raise exception 'another user can read % disciplines', n; end if;
  select count(*) into n from public.discipline_checks;
  if n <> 0 then raise exception 'another user can read % discipline check-ins', n; end if;
  other := current_setting('test.discipline')::uuid;
  begin
    execute format('insert into public.discipline_checks (discipline_id, day) values (%L, %L)', other, '2026-11-29');
    raise exception 'a user checked off someone else''s discipline';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Hidden Google events and slot take-overs are private, and a hide is stored once.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
insert into public.calendar_hides (scope, key, label) values ('calendar', 'team@group.calendar.google.com', 'SMA Team');
insert into public.calendar_hides (scope, key) values ('calendar', 'team@group.calendar.google.com') on conflict (user_id, scope, key) do nothing;
insert into public.blocks (date, name, start_time, source_event_id) values (current_date, 'Content', '14:30', 'me@x.com:ev1');
do $$
declare n int;
begin
  select count(*) into n from public.calendar_hides;
  if n <> 1 then raise exception 'expected 1 hide, got %', n; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.calendar_hides;
  if n <> 0 then raise exception 'another user can read % calendar hides', n; end if;
  select count(*) into n from public.blocks where source_event_id is not null;
  if n <> 0 then raise exception 'another user can see % taken-over events', n; end if;
end $$;
reset role;

-- Actions on milestones: an action can point at its owner's milestone, never another user's; deleting the milestone frees it.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare g uuid; m uuid; a uuid; left_on uuid;
begin
  insert into public.goals (area_id, goal) select id, 'Ship the portal' from public.areas where name = 'General' limit 1 returning id into g;
  insert into public.milestones (goal_id, title) values (g, 'Beta live') returning id into m;
  insert into public.items (title, goal_id, milestone_id) values ('Build upload', g, m) returning id into a;
  update public.items set done_at = now() where id = a;
  if (select done_at from public.milestones where id = m) is not null then raise exception 'milestone ticked without asking'; end if;
  perform set_config('test.milestone', m::text, true);
  insert into public.milestones (goal_id, title) values (g, 'Throwaway') returning id into m;
  update public.items set milestone_id = m where id = a;
  delete from public.milestones where id = m;
  select milestone_id into left_on from public.items where id = a;
  if left_on is not null then raise exception 'deleting a milestone left its actions pointing at it'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
begin
  insert into public.items (title, milestone_id) values ('sneaky', current_setting('test.milestone')::uuid);
  raise exception 'user B attached a task to user A''s milestone';
exception when foreign_key_violation then null;
end $$;
reset role;

-- Attachments: own rows only, only on your own tasks, under your own folder; the task keeps a count.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare a uuid; n int;
begin
  insert into public.items (title) values ('Receipt for the trip') returning id into a;
  perform set_config('test.attach_item', a::text, true);
  insert into public.item_attachments (item_id, path, name, mime, size)
    values (a, '00000000-0000-0000-0000-0000000000a0/' || a || '/x-receipt.jpg', 'receipt.jpg', 'image/jpeg', 1200);
  insert into public.item_attachments (item_id, path, name, mime, size)
    values (a, '00000000-0000-0000-0000-0000000000a0/' || a || '/y-plan.pdf', 'plan.pdf', 'application/pdf', 9000);
  select attachment_count into n from public.items where id = a;
  if n <> 2 then raise exception 'task shows % attachments, expected 2', n; end if;
  delete from public.item_attachments where name = 'plan.pdf';
  select attachment_count into n from public.items where id = a;
  if n <> 1 then raise exception 'task shows % attachments after a delete, expected 1', n; end if;
  begin
    insert into public.item_attachments (item_id, path, name, mime, size)
      values (a, '00000000-0000-0000-0000-0000000000b0/' || a || '/z.jpg', 'z.jpg', 'image/jpeg', 1);
    raise exception 'an attachment was saved outside its owner''s folder';
  exception when check_violation then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int; a uuid := current_setting('test.attach_item')::uuid;
begin
  select count(*) into n from public.item_attachments;
  if n <> 0 then raise exception 'user B can see % of user A''s attachments', n; end if;
  begin
    insert into public.item_attachments (item_id, path, name, mime, size)
      values (a, '00000000-0000-0000-0000-0000000000b0/' || a || '/z.jpg', 'z.jpg', 'image/jpeg', 1);
    raise exception 'user B attached a file to user A''s task';
  exception when insufficient_privilege then null;
  end;
  -- Where Storage exists, B can't write into A's folder.
  if to_regclass('storage.objects') is not null then
    begin
      execute format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'attachments',
        '00000000-0000-0000-0000-0000000000a0/' || a || '/evil.jpg');
      raise exception 'user B wrote into user A''s attachments folder';
    exception when insufficient_privilege then null;
    end;
  end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare n int;
begin
  delete from public.items where id = current_setting('test.attach_item')::uuid;
  select count(*) into n from public.item_attachments;
  if n <> 0 then raise exception 'deleting a task left % attachment rows', n; end if;
end $$;
reset role;

-- Coach link: the anon page sees only shared projects, without notes, and nothing once revoked or expired.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare a uuid; shared uuid; hidden uuid; tok text;
begin
  select id into a from public.areas where name = 'General' limit 1;
  insert into public.projects (area_id, title, coach_shared) values (a, 'Coach sees this', true) returning id into shared;
  insert into public.projects (area_id, title) values (a, 'Private project') returning id into hidden;
  insert into public.items (title, project_id, area_id, notes) values ('Shared action', shared, a, 'secret note');
  insert into public.coach_links default values returning token into tok;
  if length(tok) < 60 then raise exception 'coach token too short: %', length(tok); end if;
  perform set_config('test.coach_token', tok, true);
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.coach_links) then raise exception 'another user can read coach links'; end if;
end $$;
reset role;
set local role anon;
do $$
declare v jsonb;
begin
  v := public.coach_view(current_setting('test.coach_token'));
  if v is null then raise exception 'valid coach link returned nothing'; end if;
  if jsonb_array_length(v->'projects') <> 1 or v->'projects'->0->>'title' <> 'Coach sees this' then
    raise exception 'coach view shows the wrong projects: %', v->'projects';
  end if;
  if v::text like '%secret note%' then raise exception 'coach view leaks action notes'; end if;
  if public.coach_view('nope') is not null then raise exception 'unknown token returned data'; end if;
  begin
    if exists (select 1 from public.projects) then raise exception 'anon can read projects directly'; end if;
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
update public.coach_links set expires_at = now() - interval '1 minute' where token = current_setting('test.coach_token');
set local role anon;
do $$ begin
  if public.coach_view(current_setting('test.coach_token')) is not null then raise exception 'expired coach link still works'; end if;
end $$;
reset role;
update public.coach_links set expires_at = now() + interval '1 day', revoked_at = now() where token = current_setting('test.coach_token');
set local role anon;
do $$ begin
  if public.coach_view(current_setting('test.coach_token')) is not null then raise exception 'revoked coach link still works'; end if;
end $$;
reset role;

-- Merge & chunk (0034): merge folds tasks into one (estimates add, links fill in, attachments move,
-- the others go); reorder saves "My order"; neither touches another person's tasks.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  a uuid; b uuid; c uuid; fort uuid; m public.items; n int;
begin
  select id into fort from public.areas where name = 'Fortitude' and user_id = auth.uid();
  insert into public.items (title, notes, est_min) values ('Explore other uses for Caliber', 'nutrition?', 30) returning id into a;
  insert into public.items (title, area_id, est_min, chunk) values ('Use the Caliber app for gym', fort, 15, 'Gym plan') returning id into b;
  insert into public.items (title) values ('Unrelated') returning id into c;
  insert into public.item_attachments (item_id, path, name, mime, size)
    values (b, auth.uid()::text || '/' || b::text || '/x-photo.jpg', 'photo.jpg', 'image/jpeg', 10);

  m := public.merge_items(a, array[b], '  Use Caliber for gym and check nutrition ', 'combined notes');
  if m.id <> a or m.title <> 'Use Caliber for gym and check nutrition' or m.notes <> 'combined notes' then
    raise exception 'merge kept the wrong title/notes: %', row_to_json(m);
  end if;
  if m.est_min <> 45 then raise exception 'merged estimate is %, expected 45', m.est_min; end if;
  if m.area_id is distinct from fort or m.chunk is distinct from 'Gym plan' then raise exception 'merge lost the other task''s links'; end if;
  if m.attachment_count <> 1 then raise exception 'merged attachment count is %', m.attachment_count; end if;
  select count(*) into n from public.item_attachments where item_id = a;
  if n <> 1 then raise exception 'attachment did not move to the merged task'; end if;
  if exists (select 1 from public.items where id = b) then raise exception 'merged-away task still exists'; end if;

  begin
    perform public.merge_items(a, array[a], 'x', null);
    raise exception 'merging a task into itself was allowed';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.merge_items(a, array[c], '   ', null);
    raise exception 'a blank merged title was allowed';
  exception when invalid_parameter_value then null;
  end;

  perform public.reorder_items(array[c, a]);
  if (select inbox_sort from public.items where id = c) <> 1 or (select inbox_sort from public.items where id = a) <> 2 then
    raise exception 'reorder did not save the order';
  end if;
  perform set_config('test.merge_keep', a::text, true);
  perform set_config('test.merge_other', c::text, true);
end $$;
reset role;
-- Another user can't merge, reorder, or pull in someone else's tasks.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
set local role authenticated;
do $$
declare mine uuid;
begin
  insert into public.items (title) values ('Mine') returning id into mine;
  begin
    perform public.merge_items(mine, array[current_setting('test.merge_keep')::uuid], 'stolen', null);
    raise exception 'merged another user''s task';
  exception when no_data_found then null;
  end;
  perform public.reorder_items(array[current_setting('test.merge_other')::uuid]);
end $$;
reset role;
do $$ begin
  if (select inbox_sort from public.items where id = current_setting('test.merge_other')::uuid) <> 1 then
    raise exception 'another user reordered someone else''s task';
  end if;
  if not exists (select 1 from public.items where id = current_setting('test.merge_keep')::uuid) then
    raise exception 'another user deleted a task through merge';
  end if;
end $$;
-- Google tokens are write-only from the browser; only the server (service role) reads them.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
-- Tokens are saved through save_google_tokens(); a second save without a refresh token keeps the first one.
select public.save_google_tokens('at-1', 'rt-secret', 3600);
select public.save_google_tokens('at-2', null, 3600);
do $$ begin
  insert into public.user_integrations (provider, access_token, refresh_token) values ('google_calendar', 'x', 'y');
  raise exception 'a signed-in user can write Google tokens directly';
exception when insufficient_privilege then null;
end $$;
do $$
declare n int;
begin
  select count(*) into n from public.user_integrations where provider = 'google_calendar';
  if n <> 1 then raise exception 'user should see their one integration row (non-secret columns), saw %', n; end if;
  begin
    perform refresh_token from public.user_integrations;
    raise exception 'a signed-in user can read the Google refresh token';
  exception when insufficient_privilege then null;
  end;
  begin
    perform access_token from public.user_integrations;
    raise exception 'a signed-in user can read the Google access token';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role service_role;
do $$ begin
  if (select refresh_token from public.user_integrations
      where user_id = '00000000-0000-0000-0000-0000000000a0' and provider = 'google_calendar') is distinct from 'rt-secret' then
    raise exception 'the server cannot read the refresh token, or a save without one wiped it';
  end if;
  if (select access_token from public.user_integrations
      where user_id = '00000000-0000-0000-0000-0000000000a0' and provider = 'google_calendar') is distinct from 'at-2' then
    raise exception 'the newest access token was not saved';
  end if;
end $$;
reset role;

-- AI loop guard: counts per user per minute, refuses past the limit, anon refused.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$ begin
  if not public.ai_call_allowed(2) then raise exception 'first AI call refused'; end if;
  if not public.ai_call_allowed(2) then raise exception 'second AI call refused'; end if;
  if public.ai_call_allowed(2) then raise exception 'third AI call in a minute allowed past a limit of 2'; end if;
  begin
    perform 1 from private.ai_call_windows;
    raise exception 'a signed-in user can read the AI call counters';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$ begin
  if not public.ai_call_allowed(2) then raise exception 'one user''s AI calls counted against another'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  perform public.ai_call_allowed(30);
  raise exception 'anon can call the AI guard';
exception when insufficient_privilege then null;
end $$;
reset role;

-- Capture tokens: hash stored, hash never readable from the browser, only the server resolves a token.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
insert into public.capture_tokens (label, token_hash) values ('Watch', repeat('ab', 32));
do $$
declare n int;
begin
  select count(*) into n from public.capture_tokens where label = 'Watch' and revoked_at is null;
  if n <> 1 then raise exception 'user cannot list their capture token'; end if;
  begin
    perform token_hash from public.capture_tokens;
    raise exception 'a signed-in user can read capture token hashes';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.capture_token_use(repeat('ab', 32), 30);
    raise exception 'a signed-in user can resolve capture tokens';
  exception when insufficient_privilege then null;
  end;
  begin
    perform window_count from public.capture_tokens;
    raise exception 'a signed-in user can read the capture rate counter';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.capture_tokens (label, token_hash) values ('Bad', 'not-a-hash');
    raise exception 'a malformed capture token hash was accepted';
  exception when check_violation then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.capture_tokens;
  if n <> 0 then raise exception 'another user can see % capture tokens', n; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  perform public.capture_token_use(repeat('ab', 32), 30);
  raise exception 'anon can resolve capture tokens';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role service_role;
do $$
declare r record;
begin
  select * into r from public.capture_token_use(repeat('ab', 32), 2);
  if r.user_id is distinct from '00000000-0000-0000-0000-0000000000a0' or not r.allowed then
    raise exception 'the server cannot resolve a live capture token';
  end if;
  if (select last_used_at from public.capture_tokens where token_hash = repeat('ab', 32)) is null then
    raise exception 'using a capture token does not record last use';
  end if;
  select * into r from public.capture_token_use(repeat('ab', 32), 2);
  if not r.allowed then raise exception 'second capture refused under a limit of 2'; end if;
  select * into r from public.capture_token_use(repeat('ab', 32), 2);
  if r.allowed then raise exception 'third capture in an hour allowed past a limit of 2'; end if;
  -- An hour later the window starts over.
  update public.capture_tokens set window_start = now() - interval '61 minutes' where token_hash = repeat('ab', 32);
  select * into r from public.capture_token_use(repeat('ab', 32), 2);
  if not r.allowed then raise exception 'capture limit did not reset after an hour'; end if;
  if exists (select 1 from public.capture_token_use(repeat('cd', 32), 30)) then
    raise exception 'an unknown capture token resolved';
  end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
update public.capture_tokens set revoked_at = now() where label = 'Watch';
reset role;
set local role service_role;
do $$ begin
  if exists (select 1 from public.capture_token_use(repeat('ab', 32), 30)) then
    raise exception 'a revoked capture token still resolves';
  end if;
end $$;
reset role;

-- Celebrations: the starter menu seeds once; wins prompt once per (kind, ref); own rows only;
-- a win can't point at someone else's celebration.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare n int; c uuid;
begin
  perform public.seed_celebrations();
  perform public.seed_celebrations();
  select count(*) into n from public.celebrations;
  if n <> 15 then raise exception 'starter menu seeded % items, expected 15', n; end if;
  select id into c from public.celebrations where need = 'connection' limit 1;
  perform set_config('test.celebration', c::text, true);
  insert into public.wins (kind, ref_key, title) values ('milestone', 'm1', 'Portal beta');
  insert into public.wins (kind, ref_key, title) values ('milestone', 'm1', 'Portal beta') on conflict do nothing;
  select count(*) into n from public.wins;
  if n <> 1 then raise exception 'the same win was logged % times', n; end if;
  update public.wins set celebration_id = c, need = 'connection', celebrated_at = now();
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.celebrations;
  if n <> 0 then raise exception 'another user can read % celebrations', n; end if;
  select count(*) into n from public.wins;
  if n <> 0 then raise exception 'another user can read % wins', n; end if;
  begin
    insert into public.wins (kind, ref_key, title, celebration_id) values ('project', 'p1', 'x', current_setting('test.celebration')::uuid);
    raise exception 'a win pointed at someone else''s celebration';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Resets: seeded once from Ryan's list, own rows only.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare n int;
begin
  perform public.seed_resets();
  perform public.seed_resets();
  select count(*) into n from public.resets;
  if n <> 11 then raise exception 'resets seeded % items, expected 11', n; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.resets;
  if n <> 0 then raise exception 'another user can read % resets', n; end if;
end $$;
reset role;

-- Sort & sequence: an action can only wait on one of your own actions in the same project, and
-- apply_sequence sets the chunk order and each action's must/maybe/seq/waits_on in one call, own rows only.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare pr uuid; other uuid; a uuid; b uuid; c uuid; loose uuid; r record;
begin
  insert into public.projects (area_id, title) values ((select id from public.areas limit 1), 'Seq') returning id into pr;
  insert into public.projects (area_id, title) values ((select id from public.areas limit 1), 'Other') returning id into other;
  insert into public.items (title, project_id, chunk) values ('Ask Jen', pr, 'Gym') returning id into a;
  insert into public.items (title, project_id, chunk) values ('Block gym time', pr, 'Gym') returning id into b;
  insert into public.items (title, project_id) values ('Smart scale', pr) returning id into c;
  insert into public.items (title, project_id) values ('Elsewhere', other) returning id into loose;
  perform set_config('test.seq_project', pr::text, true);
  perform set_config('test.seq_item', a::text, true);
  begin
    update public.items set waits_on = loose where id = b;
    raise exception 'an action waited on one from another project';
  exception when foreign_key_violation then null;
  end;
  begin
    update public.items set waits_on = b where id = b;
    raise exception 'an action waited on itself';
  exception when check_violation then null;
  end;
  perform public.apply_sequence(pr,
    jsonb_build_array(jsonb_build_object('name', 'Gym', 'why', 'Time first')),
    jsonb_build_array(
      jsonb_build_object('id', a, 'must', true, 'maybe', false, 'seq', 1, 'chunk', 'Gym'),
      jsonb_build_object('id', b, 'must', true, 'maybe', false, 'seq', 2, 'chunk', 'Gym', 'waits_on', a),
      jsonb_build_object('id', c, 'must', false, 'maybe', true, 'seq', null, 'chunk', null)));
  select must, maybe, seq, waits_on into r from public.items where id = b;
  if not (r.must and not r.maybe and r.seq = 2 and r.waits_on = a) then raise exception 'apply_sequence did not set the action: %', r; end if;
  select maybe, seq into r from public.items where id = c;
  if not (r.maybe and r.seq is null) then raise exception 'apply_sequence did not shelve the maybe'; end if;
  if (select chunk_order->0->>'name' from public.projects where id = pr) <> 'Gym' then raise exception 'chunk order not saved'; end if;
  -- Re-approving with the link reversed works (old links are cleared first).
  perform public.apply_sequence(pr, '[]'::jsonb, jsonb_build_array(
    jsonb_build_object('id', b, 'must', true, 'seq', 1, 'chunk', 'Gym'),
    jsonb_build_object('id', a, 'must', true, 'seq', 2, 'chunk', 'Gym', 'waits_on', b)));
  if (select waits_on from public.items where id = a) <> b then raise exception 'reversed link not saved'; end if;
  -- Deleting the action it waits on frees the other.
  delete from public.items where id = b;
  if (select waits_on from public.items where id = a) is not null then raise exception 'waits_on survived the delete'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.apply_sequence(current_setting('test.seq_project')::uuid, '[]'::jsonb,
      jsonb_build_array(jsonb_build_object('id', current_setting('test.seq_item'), 'maybe', true)));
    raise exception 'another user applied a sequence to someone else''s project';
  exception when no_data_found then null;
  end;
end $$;
reset role;


-- Day deck (0045): values seed once, own rows only; one check-in per day; ratings must be an object.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare n int; v uuid;
begin
  perform public.seed_values();
  perform public.seed_values();
  select count(*) into n from public.life_values;
  if n <> 6 then raise exception 'values seeded % rows, expected 6', n; end if;
  select id into v from public.life_values where name = 'Discipline';
  perform set_config('test.value', v::text, true);
  insert into public.deck_cards (kind, body) values ('resolution', 'Lead my family first.');
  insert into public.day_checkins (day, value_id, area_ratings) values ('2026-12-15', v, '{"x": 3}');
  begin
    insert into public.day_checkins (day) values ('2026-12-15');
    raise exception 'two check-ins on one day';
  exception when unique_violation then null;
  end;
  begin
    insert into public.day_checkins (day, area_ratings) values ('2026-12-16', '[]');
    raise exception 'area_ratings accepted an array';
  exception when check_violation then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select (select count(*) from public.life_values) + (select count(*) from public.deck_cards) + (select count(*) from public.day_checkins) into n;
  if n <> 0 then raise exception 'another user can read % day-deck rows', n; end if;
  update public.deck_cards set saved_at = now();
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'another user changed % deck cards', n; end if;
end $$;
reset role;

-- Plan the week (0046): a Teamwork task is planned into one of his own work blocks, once; others see none.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare b uuid;
begin
  insert into public.blocks (date, name, kind, length_min) values ('2026-12-21', 'Client work', 'work', 180) returning id into b;
  perform set_config('test.work_block', b::text, true);
  insert into public.planned_teamwork (teamwork_task_id, block_id, name, est_min) values (42, b, 'SEO report', 120);
  begin
    insert into public.planned_teamwork (teamwork_task_id, block_id, name) values (42, b, 'SEO report');
    raise exception 'one Teamwork task planned twice';
  exception when unique_violation then null;
  end;
  begin
    insert into public.blocks (date, name, kind) values ('2026-12-21', 'x', 'play');
    raise exception 'block kind accepted play';
  exception when check_violation then null;
  end;
  insert into public.items (title, work, chunk) values ('Reply to Mark', true, 'Comms');
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.planned_teamwork;
  if n <> 0 then raise exception 'another user can read % planned Teamwork tasks', n; end if;
  begin
    insert into public.planned_teamwork (teamwork_task_id, block_id, name) values (7, current_setting('test.work_block')::uuid, 'x');
    raise exception 'planned a Teamwork task into someone else''s block';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Notebooks and About me (0047, 0052): his notebooks are seeded once and private; About me has one row per section.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare n int;
begin
  insert into public.notes (title, kind) values ('Plaud call', 'recording');
  perform public.seed_notebooks_for_me();
  perform public.seed_notebooks_for_me();
  select count(*) into n from public.notebooks;
  if n <> 4 then raise exception 'expected 4 seeded notebooks, got %', n; end if;
  if not (select ink and ai_read and find_commitments from public.notebooks where key = 'sunday') then
    raise exception 'Sunday should be an ink notebook Helm reads';
  end if;
  -- No Recordings notebook since 0052: a recording stays under Other notes.
  if not exists (select 1 from public.notes where title = 'Plaud call' and notebook_id is null) then
    raise exception 'recording was filed into a notebook';
  end if;
  if (select prompts[1] from public.notebooks where key = 'devotional') <> 'What did I just read?' then
    raise exception 'devotional prompts wrong';
  end if;
  insert into public.helm_context (kind, section, body) values ('about', 'who', 'Agency owner.');
  begin
    insert into public.helm_context (kind, section, body) values ('about', 'who', 'again');
    raise exception 'two Who I am sections';
  exception when unique_violation then null;
  end;
  begin
    perform public.seed_notebooks_for('00000000-0000-0000-0000-0000000000b0');
    raise exception 'the browser seeded someone else''s notebooks';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.notebooks;
  if n <> 0 then raise exception 'another user can read % notebooks', n; end if;
  select count(*) into n from public.helm_context where kind = 'about';
  if n <> 0 then raise exception 'another user can read About me'; end if;
end $$;
reset role;

-- Sunday ink (0054): strokes are private and can only hang off your own note.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
insert into public.notes (id, title) values ('00000000-0000-0000-0000-00000000ee01', 'Sunday ink');
insert into public.note_ink (note_id, pages) values ('00000000-0000-0000-0000-00000000ee01', '[{"strokes":[]}]');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.note_ink;
  if n <> 0 then raise exception 'another user can read ink'; end if;
  insert into public.notes (id, title) values ('00000000-0000-0000-0000-00000000ee02', 'mine');
  begin
    insert into public.note_ink (note_id) values ('00000000-0000-0000-0000-00000000ee01');
    raise exception 'ink attached to someone else''s note';
  exception when insufficient_privilege or unique_violation then null;
  end;
end $$;
reset role;

-- Task batches (0050): four defaults seeded once, private, and a task can't point at someone else's batch.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare n int; b uuid; it uuid;
begin
  perform public.seed_task_batches();
  perform public.seed_task_batches();
  select count(*) into n from public.task_batches;
  if n <> 4 then raise exception 'expected 4 seeded batches, got %', n; end if;
  select id into b from public.task_batches where name = 'Family';
  insert into public.items (title, batch_id) values ('Batch me', b) returning id into it;
  if (select batch_id from public.items where id = it) is distinct from b then raise exception 'batch not kept'; end if;
  delete from public.task_batches where id = b;
  if (select batch_id from public.items where id = it) is not null then raise exception 'deleting a batch kept the link'; end if;
  perform set_config('test.theirs', (select id::text from public.task_batches limit 1), true);
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int; it uuid;
begin
  select count(*) into n from public.task_batches;
  if n <> 0 then raise exception 'another user can read % batches', n; end if;
  insert into public.items (title, batch_id) values ('Sneaky', current_setting('test.theirs')::uuid) returning id into it;
  if (select batch_id from public.items where id = it) is not null then raise exception 'task joined another user''s batch'; end if;
end $$;
reset role;

-- Teamwork moves (0055): Helm's own record of what went to Teamwork, private to its owner and never edited.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
insert into public.teamwork_moves (title, project) values ('Send the SOW', 'Caliber');
do $$
begin
  update public.teamwork_moves set title = 'changed';
  raise exception 'a move record can be edited';
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.teamwork_moves;
  if n <> 0 then raise exception 'another user can read % moves', n; end if;
end $$;
reset role;

-- Subtasks (0056): one level, your own; they follow the main task when it is finished, reopened, repeated or merged.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
do $$
declare fam uuid; fun uuid; m uuid; s1 uuid; s2 uuid; other uuid; nxt uuid; b uuid; p uuid; n int; r public.items;
begin
  select id into fam from public.areas where name = 'Family';
  select id into fun from public.areas where name = 'Faith';
  insert into public.task_batches (name, color) values ('Trips', '#009E91') returning id into b;
  insert into public.items (title, area_id, batch_id, due_date, repeat) values ('Plan the trip', fam, b, '2030-01-07', 'weekly') returning id into m;
  insert into public.items (title, parent_id, batch_id, repeat, someday) values ('Book the cabin', m, b, 'daily', true) returning id into s1;
  insert into public.items (title, parent_id, due_date) values ('Call the park', m, '2030-01-05') returning id into s2;
  select * into r from public.items where id = s1;
  if r.area_id is distinct from fam or r.batch_id is not null or r.repeat <> 'never' or r.someday or r.due_date is not null then
    raise exception 'subtask kept its own area, batch, repeat or someday: %', row_to_json(r);
  end if;
  update public.items set area_id = fun, work = true where id = m;
  if (select count(*) from public.items where parent_id = m and area_id = fun and work) <> 2 then raise exception 'subtasks did not follow the area'; end if;

  begin
    insert into public.items (title, parent_id) values ('Too deep', s1);
    raise exception 'a subtask got a subtask';
  exception when invalid_parameter_value then null;
  end;
  insert into public.items (title) values ('Other') returning id into other;
  begin
    update public.items set parent_id = other where id = m;
    raise exception 'a task with subtasks became a subtask';
  exception when invalid_parameter_value then null;
  end;
  begin
    update public.items set parent_id = id where id = other;
    raise exception 'a task became its own subtask';
  exception when invalid_parameter_value or check_violation then null;
  end;
  begin
    perform public.convert_item_to_note(m, 'n', '', null);
    raise exception 'a task with subtasks became a note' using errcode = 'P0099';
  exception when raise_exception then null;
  end;

  -- One finished by itself first, then the main task finishes the other.
  perform public.finish_item(s2, (select updated_at from public.items where id = s2), null);
  perform public.finish_item(m, (select updated_at from public.items where id = m), '2030-01-14');
  if exists (select 1 from public.items where parent_id = m and done_at is null) then raise exception 'an open subtask outlived its task'; end if;
  select count(*) into n from public.item_completions where item_id in (m, s1, s2);
  if n <> 2 then raise exception 'expected 2 logged completions, got %', n; end if;
  select * into r from public.items where previous_occurrence_id = m;
  nxt := r.id;
  if r.batch_id is distinct from b or not r.work then raise exception 'the next round lost its batch or Teamwork mark'; end if;
  select count(*) into n from public.items where parent_id = nxt and done_at is null and due_date is null;
  if n <> 2 then raise exception 'the next round has % open subtasks, expected 2', n; end if;
  begin
    perform public.undo_item_completion(s1);
    raise exception 'a subtask reopened under a finished task' using errcode = 'P0099';
  exception when raise_exception then null;
  end;
  perform public.undo_item_completion(m);
  if exists (select 1 from public.items where id = nxt or parent_id = nxt) then raise exception 'undo kept the next round'; end if;
  if (select done_at from public.items where id = s1) is not null then raise exception 'undo left the subtask done'; end if;
  if (select done_at from public.items where id = s2) is null then raise exception 'undo reopened a subtask he had finished himself'; end if;

  perform public.merge_items(other, array[m], 'Merged', null);
  select count(*) into n from public.items where parent_id = other;
  if n <> 2 then raise exception 'merging lost subtasks: %', n; end if;
  delete from public.items where id = other;
  if exists (select 1 from public.items where id in (s1, s2)) then raise exception 'subtasks outlived a deleted task'; end if;
  insert into public.items (title) values ('Mine') returning id into m;
  perform set_config('test.their_item', m::text, true);
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
begin
  insert into public.items (title, parent_id) values ('Sneaky', current_setting('test.their_item')::uuid);
  raise exception 'a task joined another user''s task';
exception when foreign_key_violation then null;
end $$;
reset role;

-- 0057: hot-path indexes exist, anon cannot call item helper RPCs, and missing user_settings defaults evening prompt to 16:00.
do $$
declare idx text;
begin
  foreach idx in array array['items_open_due', 'items_user_project', 'items_open_area', 'items_prev_occurrence', 'item_completions_user_at'] loop
    if to_regclass('public.' || idx) is null then raise exception 'expected index public.%', idx; end if;
  end loop;
end $$;
set local role anon;
do $$
begin
  perform public.reorder_items(array[]::uuid[]);
  raise exception 'anon could execute reorder_items';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  perform public.merge_items('00000000-0000-0000-0000-000000000001'::uuid, array[]::uuid[], 'x', null);
  raise exception 'anon could execute merge_items';
exception when insufficient_privilege then null;
end $$;
reset role;
delete from public.user_settings where user_id = '00000000-0000-0000-0000-0000000000a0';
set local role service_role;
do $$
declare p record;
begin
  select * into p from public.claim_daily_prompts('2026-12-01 16:05');
  if p.kind is distinct from 'evening' then
    raise exception 'expected default 16:00 evening prompt without user_settings row, got %', p.kind;
  end if;
end $$;
reset role;

-- 0058: Ask Helm chat threads, messages, proposals, and user_settings.ai_model RLS.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
set local role authenticated;
do $$
declare tid uuid;
begin
  insert into public.chat_threads (kind, day, title) values ('daily', '2026-12-22', 'Today') returning id into tid;
  insert into public.chat_messages (thread_id, role, content, original_transcript) values (tid, 'user', 'Move trash to tomorrow', 'uh move trash to tomorrow');
  insert into public.chat_proposals (thread_id, kind, title, summary, operations) values (tid, 'delete_task', 'Delete task?', 'Removes it.', '[]'::jsonb);
  insert into public.user_settings (user_id, ai_model) values (auth.uid(), 'openai/gpt-5')
    on conflict (user_id) do update set ai_model = excluded.ai_model;
  if (select ai_model from public.user_settings where user_id = auth.uid()) <> 'openai/gpt-5' then
    raise exception 'ai_model did not save';
  end if;
  perform set_config('test.chat_thread', tid::text, true);
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.chat_threads where id = current_setting('test.chat_thread')::uuid) then
    raise exception 'user B saw user A chat thread';
  end if;
  begin
    insert into public.chat_messages (thread_id, role, content) values (current_setting('test.chat_thread')::uuid, 'user', 'hijack');
    raise exception 'user B wrote into user A chat thread';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.chat_proposals (thread_id, kind, title) values (current_setting('test.chat_thread')::uuid, 'delete_task', 'hijack');
    raise exception 'user B created proposal in user A thread';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 0059: Morning ritual columns on day_checkins (daily_brief, up_next_ids max 4, personal_dev_done, morning_completed_at)
-- and updated Devotional prompt 3 ("How does this apply to me?").
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  insert into public.day_checkins (day, daily_brief, up_next_ids, personal_dev_done, morning_completed_at)
  values (
    '2026-12-24',
    'Calm morning. Focus on the update before lunch.',
    array['00000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000002'::uuid],
    true,
    now()
  )
  on conflict (user_id, day) do update set daily_brief = excluded.daily_brief, up_next_ids = excluded.up_next_ids;
  begin
    update public.day_checkins set up_next_ids = array[
      '00000000-0000-0000-0000-000000000001'::uuid,
      '00000000-0000-0000-0000-000000000002'::uuid,
      '00000000-0000-0000-0000-000000000003'::uuid,
      '00000000-0000-0000-0000-000000000004'::uuid,
      '00000000-0000-0000-0000-000000000005'::uuid
    ] where day = '2026-12-24';
    raise exception 'allowed more than 4 up_next_ids';
  exception when check_violation then null;
  end;
end $$;
reset role;

-- 0060: days_off RLS & date range check, new day_checkins wrap/review columns, daily wins, review_time.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  insert into public.days_off (start_date, end_date, label) values ('2026-12-25', '2026-12-26', 'Christmas');
  begin
    insert into public.days_off (start_date, end_date, label) values ('2026-12-28', '2026-12-27', 'Bad range');
    raise exception 'allowed end_date < start_date in days_off';
  exception when check_violation then null;
  end;
  update public.day_checkins
    set wrapped_at = now(), win_text = 'Shipped Part 5', tonight_note = 'Dinner at 6', rating_scale = 5, day_off_dismissed = false
    where day = '2026-12-24';
  insert into public.wins (kind, ref_key, title) values ('daily', '2026-12-24', 'Shipped Part 5');
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.days_off where label = 'Christmas') then
    raise exception 'user B could read user A days_off';
  end if;
end $$;
reset role;

-- 0061: discuss_topics and discuss_messages RLS isolation & topic ownership check.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
set local role authenticated;
do $$
declare tid uuid;
begin
  insert into public.discuss_topics (title, summary) values ('Code review & ideas', 'Group capture-flow work')
    returning id into tid;
  insert into public.discuss_messages (topic_id, role, body) values (tid, 'user', 'Group these ideas.');
  insert into public.discuss_messages (topic_id, role, body) values (tid, 'assistant', 'Done — 3 batches.');
  if (select count(*) from public.discuss_messages where topic_id = tid) <> 2 then
    raise exception 'expected 2 discuss messages for user A';
  end if;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b0","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.discuss_topics where title = 'Code review & ideas') then
    raise exception 'user B could read user A discuss_topics';
  end if;
  if exists (select 1 from public.discuss_messages where body = 'Group these ideas.') then
    raise exception 'user B could read user A discuss_messages';
  end if;
end $$;
reset role;

rollback;
\echo 'db checks: all passed'
