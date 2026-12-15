-- Start the day, End the day and the Life Plan deck (Ryan's "HELM Fix" deck, 2026-12-15).
-- Values: his six, each with a "what it looks like" line. Deck cards: short Stories cards drafted by Helm from the
-- Mission & Resolutions and Financial Focus documents, which he edits. Day check-ins: one row per day for the deck
-- read, the morning steps, the value he chose and whether he lived it, how each area went, and the day's close.

create table public.life_values (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  looks_like text not null default '' check (char_length(looks_like) <= 200),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index life_values_user on public.life_values (user_id, sort);

create table public.deck_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('mission', 'resolution', 'financial')),
  title text not null default '' check (char_length(title) <= 80),
  body text not null check (char_length(body) between 1 and 400),
  sort integer not null default 0,
  -- ♥ on a card: it goes on "Lines that hit".
  saved_at timestamptz,
  -- Resolutions rotate, 3 a day: the ones shown longest ago come next.
  last_shown date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index deck_cards_user on public.deck_cards (user_id, kind, sort);

create table public.day_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  deck_read_at timestamptz,
  -- Start the day steps ticked: 'devotional', 'growth', 'review'.
  start_done text[] not null default '{}' check (cardinality(start_done) <= 10),
  value_id uuid references public.life_values on delete set null,
  value_lived text check (value_lived in ('no', 'some', 'yes')),
  value_note text check (char_length(value_note) <= 300),
  -- {area_id: 1 | 2 | 3} for "how did each area go today".
  area_ratings jsonb not null default '{}'::jsonb check (jsonb_typeof(area_ratings) = 'object'),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);

do $$
declare t text;
begin
  foreach t in array array['life_values', 'deck_cards', 'day_checkins'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;

-- His six values, seeded once; the lines start empty until Helm drafts them or he writes them.
create or replace function public.seed_values() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('seed_values:' || auth.uid()::text));
  if exists (select 1 from public.life_values where user_id = auth.uid()) then return; end if;
  insert into public.life_values (name, sort) values
    ('Faithfulness', 1), ('Kindness', 2), ('Mercy', 3), ('Truthfulness', 4), ('Discipline', 5), ('Joy', 6);
end $$;
revoke execute on function public.seed_values() from public, anon;
grant execute on function public.seed_values() to authenticated;

-- The evening prompt becomes End the day at 4 PM (weekends are skipped in the API).
alter table public.user_settings alter column evening_time set default '16:00';
update public.user_settings set evening_time = '16:00' where evening_time = '20:30';
-- His weekday first focus block, shown in Start the day.
alter table public.user_settings add column first_focus text not null default 'Email batch, then clock into Teamwork'
  check (char_length(first_focus) <= 120);
