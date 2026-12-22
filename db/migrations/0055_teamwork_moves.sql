-- New Today (Ryan, 2026-12-22): a task moved to Teamwork lives only in Teamwork, but Helm keeps a record of the
-- move, so the daily wrap can count it. Written by /api/teamwork/send, read by the app.

create table public.teamwork_moves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  project text,
  tasklist text,
  url text,
  moved_at timestamptz not null default now()
);
create index teamwork_moves_user on public.teamwork_moves (user_id, moved_at desc);

revoke all on public.teamwork_moves from anon, authenticated; -- Supabase grants everything by default
grant select, insert, delete on public.teamwork_moves to authenticated;
alter table public.teamwork_moves enable row level security;
create policy "own rows" on public.teamwork_moves for all using (user_id = auth.uid()) with check (user_id = auth.uid());
alter publication supabase_realtime add table public.teamwork_moves;

create index if not exists items_work_open on public.items (user_id) where work and done_at is null;
