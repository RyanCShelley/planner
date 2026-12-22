-- Part 7A (G2): Discuss — saved back-and-forth conversations per topic.
-- Each topic can optionally link to a project or area, and holds an ordered thread of messages.

create table public.discuss_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  summary text not null default '' check (char_length(summary) <= 280),
  project_id uuid references public.projects on delete set null,
  area_id uuid references public.areas on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index discuss_topics_user_updated on public.discuss_topics (user_id, updated_at desc);

revoke all on public.discuss_topics from anon, authenticated;
grant select, insert, update, delete on public.discuss_topics to authenticated;
alter table public.discuss_topics enable row level security;
create policy "own rows" on public.discuss_topics for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger touch before update on public.discuss_topics
  for each row execute function public.touch_updated_at();
alter publication supabase_realtime add table public.discuss_topics;

create table public.discuss_messages (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.discuss_topics on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  body text not null check (char_length(trim(body)) between 1 and 12000),
  created_at timestamptz not null default now()
);
create index discuss_messages_topic_created on public.discuss_messages (topic_id, created_at asc);

revoke all on public.discuss_messages from anon, authenticated;
grant select, insert, update, delete on public.discuss_messages to authenticated;
alter table public.discuss_messages enable row level security;
create policy "own rows" on public.discuss_messages for all
  using (
    user_id = auth.uid()
    and exists (
      select 1 from public.discuss_topics t
      where t.id = topic_id and t.user_id = auth.uid()
    )
  )
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.discuss_topics t
      where t.id = topic_id and t.user_id = auth.uid()
    )
  );
alter publication supabase_realtime add table public.discuss_messages;
