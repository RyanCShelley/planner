-- PR B: Pilot & Navigator companion roles and pinning on saved Channels (built on discuss_topics).
-- Existing topics default to Navigator (strategy/topics); new channels can pick Pilot (day-to-day) or Navigator (strategy).

alter table public.discuss_topics
  add column if not exists companion text not null default 'navigator'
    check (companion in ('pilot', 'navigator')),
  add column if not exists pinned boolean not null default false;

create index if not exists discuss_topics_user_pinned_updated
  on public.discuss_topics (user_id, pinned desc, updated_at desc);
