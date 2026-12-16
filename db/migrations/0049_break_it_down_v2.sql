-- Break it down v2 (Ryan, 2026-12-16): parts were too vague to act on. Now:
-- projects.dump: what he says about the project before Helm asks anything (voice or typing); every later
--   Helm call about the project reads it.
-- projects.measures: the lead measures for the project's result (4DX), short lines he keeps, e.g.
--   "Days in a row of 6:30 reading". [string]
-- Parts in projects.chunk_order grow typed keys (no schema change; see ChunkOrder in lib/types.ts):
--   kind practice|milestone|rhythm, cadence/days/times_per_week/at/minutes/target_days/cue/smallest/if_slips,
--   how_much/then_next, how_often/for_what, first_move, discipline_id.
-- disciplines.target_days: "counts as a routine after N in a row"; disciplines.project_id: the project a
--   Discipline was made from (Break it down's "Make it a Discipline").
alter table public.projects
  add column dump text check (char_length(dump) <= 6000),
  add column measures jsonb not null default '[]'::jsonb,
  add constraint projects_measures_array check (jsonb_typeof(measures) = 'array'),
  add constraint projects_measures_size check (octet_length(measures::text) <= 2000);

-- Typed parts carry more text than v1's name/why/done_when; keep the list bounded.
alter table public.projects
  add constraint projects_chunk_order_size check (octet_length(chunk_order::text) <= 24000);

alter table public.disciplines
  add column target_days smallint check (target_days between 1 and 365),
  add column project_id uuid references public.projects on delete set null;
