-- Files (photos, PDFs, documents) attached to a task. The file itself lives in the private
-- Supabase Storage bucket "attachments" at <user id>/<item id>/<random>-<name>; this table lists them.
create table public.item_attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  item_id uuid not null references public.items on delete cascade,
  path text not null unique check (char_length(path) <= 400),
  name text not null check (char_length(name) between 1 and 200),
  mime text not null check (char_length(mime) <= 120),
  size bigint not null check (size >= 0),
  created_at timestamptz not null default now(),
  -- The file must sit under the owner's own folder and this task's folder.
  check (path like user_id::text || '/' || item_id::text || '/%')
);
create index item_attachments_item on public.item_attachments (item_id, created_at);

grant select, insert, delete on public.item_attachments to authenticated;
alter table public.item_attachments enable row level security;
-- An attachment can only point at one of your own tasks.
create policy "own rows" on public.item_attachments for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (
    select 1 from public.items i where i.id = item_id and i.user_id = auth.uid()));

-- Task rows show a paperclip without loading the attachments, so keep a count on the task.
alter table public.items add column attachment_count integer not null default 0;

create or replace function public.item_attachment_count() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.items set attachment_count = attachment_count + 1 where id = new.item_id;
  else
    update public.items set attachment_count = greatest(attachment_count - 1, 0) where id = old.item_id;
  end if;
  return null;
end $$;
revoke execute on function public.item_attachment_count() from public, anon, authenticated;
create trigger item_attachment_count after insert or delete on public.item_attachments
  for each row execute function public.item_attachment_count();

-- The private bucket and who may touch its files. Skipped where there is no Storage (plain Postgres checks).
do $$ begin
  if to_regclass('storage.buckets') is null then
    raise notice 'no storage schema; skipping the attachments bucket';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('attachments', 'attachments', false, 25 * 1024 * 1024, array[
    'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif',
    'application/pdf', 'text/plain', 'text/csv', 'text/markdown',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ])
  on conflict (id) do update set public = false,
    file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  -- Each person reads, adds and removes files only in their own folder.
  execute $p$ create policy "attachments own folder read" on storage.objects for select to authenticated
    using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text) $p$;
  execute $p$ create policy "attachments own folder insert" on storage.objects for insert to authenticated
    with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text) $p$;
  execute $p$ create policy "attachments own folder delete" on storage.objects for delete to authenticated
    using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text) $p$;
end $$;

-- Other devices see new attachments without a reload.
alter publication supabase_realtime add table public.item_attachments;
