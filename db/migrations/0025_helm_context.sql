-- What the person tells Helm directly, read by every Helm AI call (a CLAUDE.md for Helm).
--   instructions: one free-form text per person ("Always…", "Never…", how they work).
--   doc: reference material they paste or upload (life plan, role descriptions). Each can be switched off.
create table public.helm_context (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('instructions', 'doc')),
  title text not null default '' check (char_length(title) <= 120),
  body text not null default '' check (char_length(body) <= 20000),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index helm_context_one_instructions on public.helm_context (user_id) where kind = 'instructions';
create index helm_context_user on public.helm_context (user_id, created_at);

grant select, insert, update, delete on public.helm_context to authenticated;
alter table public.helm_context enable row level security;
create policy "own rows" on public.helm_context for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
