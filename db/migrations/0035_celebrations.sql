-- Celebrations (Phase 4a): a menu of rewards Ryan writes himself, each tagged with one of the six
-- human needs and a size, plus a log of wins. Helm celebrates a win in proportion to its size:
--   Today's three done -> a short animation (no pick)
--   discipline streak 7 / 30 / 100 -> pick an S celebration
--   milestone done -> pick an M celebration
--   project or standalone goal done -> recap, pick an L celebration
-- Picking a celebration is his permission; it is logged on the win.

create table public.celebrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  need text not null check (need in ('certainty','variety','significance','connection','growth','contribution')),
  size text not null default 'M' check (size in ('S','M','L')),
  sort integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index celebrations_user on public.celebrations (user_id, need, sort);

create table public.wins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('three','streak','milestone','project','goal')),
  -- What the win is about, unique per kind: the day for 'three', the milestone/project/goal id,
  -- or "<discipline id>:<mark>:<last done day>" for a streak (so a later streak can reach 30 again).
  ref_key text not null check (char_length(ref_key) <= 200),
  title text not null check (char_length(title) between 1 and 300),
  mark integer,
  celebration_id uuid references public.celebrations on delete set null,
  -- Copied at pick time, so the needs view keeps working if the menu item is edited or removed.
  need text check (need in ('certainty','variety','significance','connection','growth','contribution')),
  celebrated_at timestamptz,
  -- Finished before celebrations existed: logged so it never prompts, and hidden from the Wins tab.
  prior boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- One prompt per win, even when two devices notice it at once.
  unique (user_id, kind, ref_key)
);
create index wins_user_created on public.wins (user_id, created_at desc);

grant select, insert, update, delete on public.celebrations, public.wins to authenticated;
alter table public.celebrations enable row level security;
alter table public.wins enable row level security;
create policy "own rows" on public.celebrations for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- A win can only point at one of your own celebrations.
create policy "own rows" on public.wins for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and (celebration_id is null or exists (
    select 1 from public.celebrations c where c.id = celebration_id and c.user_id = auth.uid())));
create trigger touch before update on public.celebrations for each row execute function public.touch_updated_at();
create trigger touch before update on public.wins for each row execute function public.touch_updated_at();

-- Starter menu (Ryan chose seeded placeholders he edits). Runs as the caller, only when they have no
-- celebrations yet; the advisory lock stops two devices seeding twice.
create or replace function public.seed_celebrations() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('seed_celebrations:' || auth.uid()::text));
  if exists (select 1 from public.celebrations where user_id = auth.uid()) then return; end if;
  insert into public.celebrations (title, need, size, sort) values
    ('Guilt-free rest afternoon', 'certainty', 'M', 1),
    ('Sleep in Saturday', 'certainty', 'S', 2),
    ('Trail run somewhere new', 'variety', 'M', 1),
    ('Try a new recipe', 'variety', 'S', 2),
    ('Day trip, no plan', 'variety', 'L', 3),
    ('Share the win with my coach', 'significance', 'M', 1),
    ('Frame the result', 'significance', 'L', 2),
    ('Breakfast out with my wife', 'connection', 'M', 1),
    ('Call a friend', 'connection', 'S', 2),
    ('Weekend away with my wife', 'connection', 'L', 3),
    ('The book I''ve been eyeing', 'growth', 'S', 1),
    ('New lifting shoes', 'growth', 'M', 2),
    ('A course I want', 'growth', 'L', 3),
    ('Team lunch on me', 'contribution', 'L', 1),
    ('Give to someone in need', 'contribution', 'M', 2);
end $$;
revoke execute on function public.seed_celebrations() from public, anon;
grant execute on function public.seed_celebrations() to authenticated;

-- Everything already finished counts as seen, so editing an old project later never celebrates it.
insert into public.wins (user_id, kind, ref_key, title, prior)
select m.user_id, 'milestone', m.id::text, left(coalesce(nullif(m.title, ''), 'Milestone'), 300), true from public.milestones m where m.done_at is not null
union all
select p.user_id, 'project', p.id::text, left(coalesce(nullif(p.title, ''), 'Project'), 300), true from public.projects p where p.status = 'done'
union all
select g.user_id, 'goal', g.id::text, left(coalesce(nullif(g.goal, ''), 'Goal'), 300), true from public.goals g where g.status = 'done' and g.project_id is null
on conflict do nothing;

alter publication supabase_realtime add table public.celebrations, public.wins;
