-- Plan the week (Ryan's "HELM Fix" deck, 2026-12-15): Capture > Batch > Teamwork commitments > Time blocks >
-- Client work (Teamwork first) > Personal.
-- items.work: Work or Personal, set while batching; work items are sent to Teamwork.
-- Batches reuse items.chunk (the heading an Inbox item sits under; project actions already use it for parts).
-- blocks.kind: a time block for work or personal time, so the week shows how much work time is open.
-- planned_teamwork: which work block a Teamwork task is planned into. Helm never changes Teamwork for this.

alter table public.items add column if not exists work boolean not null default false;
alter table public.blocks add column if not exists kind text check (kind in ('work', 'personal'));

create table public.planned_teamwork (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  teamwork_task_id bigint not null,
  block_id uuid not null references public.blocks on delete cascade,
  name text not null check (char_length(name) between 1 and 300),
  project text not null default '' check (char_length(project) <= 200),
  est_min integer check (est_min > 0),
  url text not null default '' check (char_length(url) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, teamwork_task_id)
);
create index planned_teamwork_block on public.planned_teamwork (block_id);

grant select, insert, update, delete on public.planned_teamwork to authenticated;
alter table public.planned_teamwork enable row level security;
create policy "own rows" on public.planned_teamwork for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger touch before update on public.planned_teamwork for each row execute function public.touch_updated_at();
-- A Teamwork task can only go in his own block.
create policy "own block" on public.planned_teamwork as restrictive for all
  using (true) with check (exists (select 1 from public.blocks b where b.id = block_id and b.user_id = auth.uid()));
alter publication supabase_realtime add table public.planned_teamwork;
