-- Helm MCP (Claude reads and changes Helm, Phase 5a). Claude files notes too, including Plaud
-- recordings it pulls through the Plaud connector:
-- 1. Notes remember where they came from ("Claude", "Plaud"). Null = written in Helm.
-- 2. external_id is the source's own id (a Plaud file id), so filing the same recording twice
--    finds the first note instead of making a copy.
-- 3. A "recording" kind, so recordings can be filtered in Notes.
alter table public.notes add column if not exists source text check (char_length(source) <= 40);
alter table public.notes add column if not exists external_id text check (char_length(external_id) <= 200);
create unique index if not exists notes_external_id on public.notes (user_id, external_id) where external_id is not null;

alter table public.notes drop constraint if exists notes_kind_check;
alter table public.notes add constraint notes_kind_check check (kind in ('note', 'quote', 'reflection', 'recording'));
