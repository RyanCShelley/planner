-- Tasks page batches (Ryan, 2026-12-16, docs/helm-redesign): day-to-day personal groupings for loose tasks
-- (Home & Errands, Family, Money & Admin, Personal Growth, plus his own). Projects stay projects; a batch is
-- only for tasks outside a project. Deleting a batch leaves its tasks unbatched.

create table public.task_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  subtitle text check (char_length(subtitle) <= 60),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order integer not null default 0,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create index task_batches_user on public.task_batches (user_id, sort_order);

grant select, insert, update, delete on public.task_batches to authenticated;
alter table public.task_batches enable row level security;
create policy "own rows" on public.task_batches for all using (user_id = auth.uid()) with check (user_id = auth.uid());
alter publication supabase_realtime add table public.task_batches;

alter table public.items add column if not exists batch_id uuid references public.task_batches(id) on delete set null;
create index if not exists items_batch on public.items (batch_id) where batch_id is not null;

-- A task can only sit in one of its owner's batches (RLS hides anyone else's, so the lookup fails and it is dropped).
create or replace function public.item_batch_owned() returns trigger language plpgsql security invoker
set search_path = '' as $$
begin
  if new.batch_id is not null and (tg_op = 'INSERT' or new.batch_id is distinct from old.batch_id)
     and not exists (select 1 from public.task_batches b where b.id = new.batch_id and b.user_id = new.user_id) then
    new.batch_id := null;
  end if;
  return new;
end $$;
create trigger item_batch_owned before insert or update of batch_id on public.items
  for each row execute function public.item_batch_owned();

-- The four default batches, made once per person the first time the Tasks page finds none.
create or replace function public.seed_task_batches() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('seed_task_batches:' || auth.uid()::text));
  if exists (select 1 from public.task_batches where user_id = auth.uid()) then return; end if;
  insert into public.task_batches (name, subtitle, color, sort_order, is_default) values
    ('Home & Errands', null, '#009E91', 1, true),
    ('Family', 'Husband · Father', '#8063BC', 2, true),
    ('Money & Admin', null, '#E0A800', 3, true),
    ('Personal Growth', 'Faith · Fortitude', '#2474C6', 4, true);
end $$;
revoke execute on function public.seed_task_batches() from public, anon;
grant execute on function public.seed_task_batches() to authenticated;
