-- Break it down (Ryan's deck, 2026-12-15): Result -> Parts -> Order -> Actions on the project page.
-- projects.brief: his answers to Helm's planning interview, [{"q": question, "a": answer}], kept so later
-- Helm calls (order, actions) plan from what he said he wants.
-- Parts live in projects.chunk_order (0042), which grows optional keys per entry:
--   {"name", "why", "done_when", "waits_on": [part names]}; actions stay linked to a part by items.chunk.
alter table public.projects
  add column brief jsonb not null default '[]'::jsonb,
  add constraint projects_brief_array check (jsonb_typeof(brief) = 'array'),
  add constraint projects_brief_size check (octet_length(brief::text) <= 12000);
