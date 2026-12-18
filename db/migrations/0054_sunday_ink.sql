-- Sunday notebook with Apple Pencil (Ryan, 2026-12-18).
-- 1. notebooks.ink: entries in this notebook open on a full-screen handwriting page. Built-in "Sunday" has it on.
-- 2. note_ink holds the strokes, one row per note, kept out of `notes` so the notes list stays light.
--    pages = [{ strokes: [{ c: color, w: width, h: highlighter?, p: [x, y, pressure, x, y, pressure, ...] }] }]
--    in page units (a page is 1000 wide x 1400 tall). The transcribed text goes in notes.body like any entry,
--    so Ask Helm, About me › Lately and the Helm MCP read it without changes.

alter table public.notebooks add column ink boolean not null default false;
alter table public.notebooks drop constraint if exists notebooks_key_check;
alter table public.notebooks add constraint notebooks_key_check
  check (key in ('devotional', 'growth', 'coaching', 'recordings', 'sunday'));

create table public.note_ink (
  note_id uuid primary key references public.notes on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  pages jsonb not null default '[]'::jsonb
    check (jsonb_typeof(pages) = 'array' and jsonb_array_length(pages) <= 40 and pg_column_size(pages) <= 8000000),
  transcribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.note_ink to authenticated;
alter table public.note_ink enable row level security;
create policy "own rows" on public.note_ink for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.notes n where n.id = note_id and n.user_id = auth.uid()));
create trigger touch before update on public.note_ink for each row execute function public.touch_updated_at();

-- New people get Sunday with the other built-ins.
create or replace function public.seed_notebooks_for(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('seed_notebooks:' || uid::text));
  if exists (select 1 from public.notebooks where user_id = uid) then return; end if;
  insert into public.notebooks (user_id, key, name, icon, prompts, ai_read, find_commitments, sort, ink) values
    (uid, 'devotional', 'Devotional', '✝️',
      array['What did I just read?', 'What stuck out?', 'What do I need to change?', 'Prayer'], true, false, 1, false),
    (uid, 'sunday', 'Sunday', '⛪', '{}', true, true, 2, true),
    (uid, 'growth', 'Personal development', '🌱',
      array['What did I read, hear or practice?', 'Key idea', 'How I''ll use it'], true, false, 3, false),
    (uid, 'coaching', 'Coaching', '🧭',
      array['What came up', 'What I''m taking away', 'Commitments'], true, true, 4, false);
end $$;
revoke execute on function public.seed_notebooks_for(uuid) from public, anon, authenticated;

-- Everyone who already has notebooks gets Sunday now, right after Devotional.
insert into public.notebooks (user_id, key, name, icon, prompts, ai_read, find_commitments, sort, ink)
select u.user_id, 'sunday', 'Sunday', '⛪', '{}', true, true,
       coalesce((select sort from public.notebooks d where d.user_id = u.user_id and d.key = 'devotional'), 0) + 1, true
from (select distinct user_id from public.notebooks) u
where not exists (select 1 from public.notebooks s where s.user_id = u.user_id and s.key = 'sunday');
