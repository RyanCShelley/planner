-- Result-first projects (Ryan, 2026-12-17): Result -> By when -> Ideas -> Sharpen (Must / Maybe) ->
-- Group & order -> Schedule the musts. Ideas are project items that are not part of the plan yet.
-- items.idea: captured on a project, not yet called Must or Maybe; kept off Tasks, the Week board and the hub.
--   Must = not idea and not maybe; Maybe = items.maybe (the project's Maybe shelf, seen in Weekly Review).
-- items.idea_from: his original wording, kept when Helm (or he) sharpens the idea into an action.
-- items.spec: the action's details (see ActionSpec in lib/types.ts): kind once|practice|milestone|rhythm,
--   cue, target_days, smallest, if_slips, done_when, then_next, how_often, for_what, first_move,
--   discipline_id, asks [{field, question, options}]. How often, what time and how long reuse
--   items.repeat/repeat_days, due_time and est_min.
alter table public.items
  add column idea boolean not null default false,
  add column idea_from text check (char_length(idea_from) <= 500),
  add column spec jsonb not null default '{}'::jsonb,
  add constraint items_spec_object check (jsonb_typeof(spec) = 'object'),
  add constraint items_spec_size check (octet_length(spec::text) <= 4000);

create index items_project_idea on public.items (project_id) where idea;

-- The coach link shows the plan, not ideas he hasn't decided on yet (same function as 0030, one filter added).
create or replace function public.coach_view(link_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare link public.coach_links;
begin
  select * into link from public.coach_links
  where token = link_token and revoked_at is null and expires_at > now();
  if not found then return null; end if;
  update public.coach_links set last_viewed_at = now() where id = link.id;
  return jsonb_build_object(
    'expires_at', link.expires_at,
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'title', p.title, 'purpose', p.purpose, 'status', p.status,
        'start_date', p.start_date, 'finish_date', p.finish_date, 'created_at', p.created_at,
        'area', (select a.name from public.areas a where a.id = p.area_id),
        'goal', (select jsonb_build_object('id', g.id, 'goal', g.goal, 'start_date', g.start_date, 'weekly_target', g.weekly_target)
                 from public.goals g where g.project_id = p.id limit 1),
        'milestones', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'title', m.title, 'due_date', m.due_date, 'done_at', m.done_at) order by m.sort, m.created_at)
                 from public.milestones m join public.goals g on g.id = m.goal_id where g.project_id = p.id), '[]'::jsonb),
        'actions', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'chunk', i.chunk, 'milestone_id', i.milestone_id,
                   'due_date', i.due_date, 'due_window', i.due_window, 'done_at', i.done_at) order by i.created_at)
                 from public.items i where i.project_id = p.id and not i.idea), '[]'::jsonb),
        'completions', coalesce((select jsonb_agg(jsonb_build_object('title', i.title, 'completed_at', c.completed_at) order by c.completed_at)
                 from public.item_completions c left join public.items i on i.id = c.item_id
                 where c.project_id = p.id and c.completed_at > now() - interval '36 days'), '[]'::jsonb),
        'freezes', coalesce((select jsonb_agg(f.week_start) from public.week_freezes f join public.goals g on g.id = f.goal_id
                 where g.project_id = p.id), '[]'::jsonb)
      ) order by p.status, p.finish_date nulls last, p.created_at)
      from public.projects p where p.user_id = link.user_id and p.coach_shared
    ), '[]'::jsonb)
  );
end $$;
revoke execute on function public.coach_view(text) from public;
grant execute on function public.coach_view(text) to anon, authenticated;
