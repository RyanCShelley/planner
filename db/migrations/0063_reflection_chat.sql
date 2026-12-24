-- Devotional and Personal development are talked through with Helm (Ryan, 2026-12-24).
-- The whole conversation is kept on that day's entry, beside the answers in `fields`:
--   [{"role": "helm" | "me" | "saved", "text": "...", "q": "the prompt being discussed"}]
-- A "saved" turn marks when he saved it as that day's entry. Existing "own rows" policies on notes cover it.
alter table public.notes add column if not exists chat jsonb not null default '[]'::jsonb
  check (jsonb_typeof(chat) = 'array' and pg_column_size(chat) <= 60000);
