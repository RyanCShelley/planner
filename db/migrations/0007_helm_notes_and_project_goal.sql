-- Helm v2 Notes workspace, Project inline Goal field, and Item duration estimate.

alter table public.projects add column if not exists goal text;
alter table public.items add column if not exists est_min int;

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null default 'Untitled note',
  body text not null default '',
  kind text not null default 'note' check (kind in ('note', 'quote', 'reflection')),
  area_id uuid references public.areas on delete set null,
  image_url text,
  linked_note_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notes_user_updated on public.notes (user_id, updated_at desc);

grant select, insert, update, delete on public.notes to authenticated;

alter table public.notes enable row level security;
drop policy if exists "own rows" on public.notes;
create policy "own rows" on public.notes for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop trigger if exists touch on public.notes;
create trigger touch before update on public.notes
  for each row execute function public.touch_updated_at();

alter publication supabase_realtime add table public.notes;
