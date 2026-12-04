-- Coach share: one private, view-only link per user that shows only the projects switched on for it.
-- No sign-in: anyone holding the link can view until it expires (30 days) or is revoked. Ryan chose this.
alter table public.projects add column coach_shared boolean not null default false;

create table public.coach_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  -- Two random UUIDs (244 random bits), hex only; the only secret in the link.
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  expires_at timestamptz not null default now() + interval '30 days',
  revoked_at timestamptz,
  last_viewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index coach_links_user on public.coach_links (user_id, created_at desc);

grant select, insert, update, delete on public.coach_links to authenticated;
alter table public.coach_links enable row level security;
create policy "own rows" on public.coach_links for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger touch before update on public.coach_links for each row execute function public.touch_updated_at();

-- The coach's page reads through this one function. It returns null for an unknown, expired or revoked link,
-- and only ever the link owner's shared projects: why, goal, dates, milestones, actions (no notes) and completions.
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
                 from public.items i where i.project_id = p.id), '[]'::jsonb),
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
