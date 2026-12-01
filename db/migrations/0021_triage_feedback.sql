-- What Helm suggested for an Inbox task and what the person actually applied.
-- The next Organize sends recent rows to the model as examples, so Helm learns from approvals and edits.
-- Names (not ids) are stored because they are what the model reads.
create table public.triage_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  item_id uuid references public.items on delete set null,
  title text not null check (char_length(title) between 1 and 500),
  -- {type, area, target, est_min}: target is a project or goal name, or null.
  suggested jsonb not null,
  chosen jsonb not null,
  edited boolean not null,
  created_at timestamptz not null default now()
);
create index triage_feedback_recent on public.triage_feedback (user_id, created_at desc);

grant select, insert, delete on public.triage_feedback to authenticated;
alter table public.triage_feedback enable row level security;
create policy "own rows" on public.triage_feedback for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
