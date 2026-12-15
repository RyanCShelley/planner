-- Phase 5: Notebooks and About me (Ryan, 2026-12-15).
-- 1. Notebooks replace the flat Notes list: Devotional, Personal development, Coaching, Recordings, plus custom ones.
--    Each has its own prompts, a switch for whether Helm's AI may read it, and whether Helm looks for commitments.
--    Notes with no notebook show under "Other notes".
-- 2. A note can be a dated entry (entry_date) whose answers to the notebook's prompts are kept in `fields`
--    ([{q, a}], the prompts as they were when the entry was written).
-- 3. About me: Helm-drafted sections the person approves (helm_context kind 'about'), read by every AI call.

create table public.notebooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  -- The built-in ones keep a key so Helm can find them (Start the day opens 'devotional'); custom ones have none.
  key text check (key in ('devotional', 'growth', 'coaching', 'recordings')),
  name text not null check (char_length(name) between 1 and 60),
  icon text not null default '📓' check (char_length(icon) <= 16),
  prompts text[] not null default '{}' check (cardinality(prompts) <= 8),
  ai_read boolean not null default true,
  find_commitments boolean not null default false,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index notebooks_user_key on public.notebooks (user_id, key) where key is not null;
create index notebooks_user on public.notebooks (user_id, sort);

grant select, insert, update, delete on public.notebooks to authenticated;
alter table public.notebooks enable row level security;
create policy "own rows" on public.notebooks for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger touch before update on public.notebooks for each row execute function public.touch_updated_at();
alter publication supabase_realtime add table public.notebooks;

alter table public.notes add column notebook_id uuid references public.notebooks on delete set null;
alter table public.notes add column entry_date date;
alter table public.notes add column fields jsonb not null default '[]'::jsonb
  check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) <= 8 and pg_column_size(fields) <= 40000);
create index notes_notebook on public.notes (user_id, notebook_id, entry_date desc);

-- The built-in notebooks, made once per person. Existing Plaud recordings move into Recordings.
create or replace function public.seed_notebooks_for(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare rec uuid;
begin
  perform pg_advisory_xact_lock(hashtext('seed_notebooks:' || uid::text));
  if exists (select 1 from public.notebooks where user_id = uid) then return; end if;
  insert into public.notebooks (user_id, key, name, icon, prompts, ai_read, find_commitments, sort) values
    (uid, 'devotional', 'Devotional', '✝️',
      array['What did I just read?', 'What stuck out?', 'What do I need to change?', 'Prayer'], true, false, 1),
    (uid, 'growth', 'Personal development', '🌱',
      array['What did I read, hear or practice?', 'Key idea', 'How I''ll use it'], true, false, 2),
    (uid, 'coaching', 'Coaching', '🧭',
      array['What came up', 'What I''m taking away', 'Commitments'], true, true, 3),
    (uid, 'recordings', 'Recordings', '🎙', '{}', false, false, 4);
  select id into rec from public.notebooks where user_id = uid and key = 'recordings';
  update public.notes set notebook_id = rec where user_id = uid and kind = 'recording' and notebook_id is null;
end $$;
revoke execute on function public.seed_notebooks_for(uuid) from public, anon, authenticated;

-- The browser may only seed its own notebooks.
create or replace function public.seed_notebooks_for_me() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  perform public.seed_notebooks_for(auth.uid());
end $$;
revoke execute on function public.seed_notebooks_for_me() from public, anon;
grant execute on function public.seed_notebooks_for_me() to authenticated;

-- Everyone who already has notes gets their notebooks now, so recordings are filed before first visit.
do $$
declare u uuid;
begin
  for u in select distinct user_id from public.notes loop
    perform public.seed_notebooks_for(u);
  end loop;
end $$;

-- About me sections. body = the approved text Helm sends; draft = Helm's newer suggestion waiting for a decision.
alter table public.helm_context drop constraint if exists helm_context_kind_check;
alter table public.helm_context add constraint helm_context_kind_check check (kind in ('instructions', 'doc', 'about'));
alter table public.helm_context add column section text check (section in ('who', 'matters', 'work', 'lately'));
alter table public.helm_context add column draft text check (char_length(draft) <= 4000);
alter table public.helm_context add column drafted_at timestamptz;
alter table public.helm_context add column approved_at timestamptz;
create unique index helm_context_one_section on public.helm_context (user_id, section) where kind = 'about';
