-- A Helm slot can take over a Google event: Helm stops drawing the event and shows the slot in its place.
-- Helm only reads Google (calendar.readonly), so the event stays on Google and still shows the person busy.
alter table public.blocks add column source_event_id text check (char_length(source_event_id) <= 1100);
create index blocks_source_event on public.blocks (user_id, source_event_id) where source_event_id is not null;

-- Google events the person chose not to see in Helm. Nothing changes on Google.
-- scope: 'event' = one occurrence (key = "<calendar id>:<event id>"),
--        'series' = every occurrence of a repeating event (key = "<calendar id>:<recurring event id>"),
--        'calendar' = everything from one calendar (key = calendar id).
create table public.calendar_hides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  scope text not null check (scope in ('event','series','calendar')),
  key text not null check (char_length(key) between 1 and 1100),
  label text check (char_length(label) <= 300),
  created_at timestamptz not null default now(),
  unique (user_id, scope, key)
);

grant select, insert, update, delete on public.calendar_hides to authenticated;
alter table public.calendar_hides enable row level security;
create policy "own rows" on public.calendar_hides for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

alter publication supabase_realtime add table public.calendar_hides;

-- The Google scopes the stored token carries (space-separated), so Helm knows whether it may edit events.
-- Null = not checked yet; the API asks Google once and saves it. A fresh sign-in resets it.
alter table public.user_integrations add column scope text;
