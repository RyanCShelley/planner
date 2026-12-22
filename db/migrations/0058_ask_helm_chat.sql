-- Part 3: Ask Helm saved daily chat (and forward-compatible topic threads for Discuss),
-- server-enforced approvals for deletes/bulk edits/replans, and per-user AI model setting.

create table public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null default 'daily' check (kind in ('daily', 'topic')),
  day date,
  title text not null default '' check (char_length(title) <= 120),
  project_id uuid references public.projects on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'daily' and day is not null) or (kind = 'topic'))
);
create unique index chat_threads_daily_one
  on public.chat_threads (user_id, day)
  where kind = 'daily' and day is not null;
create index chat_threads_user_updated
  on public.chat_threads (user_id, updated_at desc);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.chat_threads on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '' check (char_length(content) <= 20000),
  original_transcript text check (original_transcript is null or char_length(original_transcript) <= 20000),
  actions jsonb not null default '[]'::jsonb check (jsonb_typeof(actions) = 'array'),
  model text check (model is null or char_length(model) <= 120),
  created_at timestamptz not null default now()
);
create index chat_messages_thread
  on public.chat_messages (thread_id, created_at asc);

create table public.chat_proposals (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.chat_threads on delete cascade,
  message_id uuid references public.chat_messages on delete set null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('delete_task', 'bulk_update', 'replan_day')),
  title text not null check (char_length(title) between 1 and 200),
  summary text not null default '' check (char_length(summary) <= 1000),
  operations jsonb not null default '[]'::jsonb check (jsonb_typeof(operations) = 'array'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'cancelled')),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index chat_proposals_thread_status
  on public.chat_proposals (user_id, thread_id, status, created_at desc);

-- Per-user AI model selection (C5) on the existing Vercel AI Gateway key.
alter table public.user_settings
  add column if not exists ai_model text check (ai_model is null or char_length(ai_model) <= 120);

-- RLS & grants
revoke all on public.chat_threads, public.chat_messages, public.chat_proposals from anon;
grant select, insert, update, delete on public.chat_threads, public.chat_messages, public.chat_proposals to authenticated;

alter table public.chat_threads enable row level security;
create policy "own rows" on public.chat_threads for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

alter table public.chat_messages enable row level security;
create policy "own rows" on public.chat_messages for all
  using (
    user_id = auth.uid()
    and exists (select 1 from public.chat_threads t where t.id = thread_id and t.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.chat_threads t where t.id = thread_id and t.user_id = auth.uid())
  );

alter table public.chat_proposals enable row level security;
create policy "own rows" on public.chat_proposals for all
  using (
    user_id = auth.uid()
    and exists (select 1 from public.chat_threads t where t.id = thread_id and t.user_id = auth.uid())
  )
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.chat_threads t where t.id = thread_id and t.user_id = auth.uid())
  );

create trigger touch before update on public.chat_threads
  for each row execute function public.touch_updated_at();

alter publication supabase_realtime add table public.chat_threads;
alter publication supabase_realtime add table public.chat_messages;
alter publication supabase_realtime add table public.chat_proposals;
