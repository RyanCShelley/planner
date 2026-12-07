-- Gmail capture (Phase 5c): an email labelled "Helm" becomes one Inbox task. The Apps Script may send the
-- same email again (a retry, or a relabel), so tasks from outside Helm carry an id that is unique per person.
alter table public.items add column if not exists external_id text check (char_length(external_id) <= 200);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'items_user_external_id_key') then
    alter table public.items add constraint items_user_external_id_key unique (user_id, external_id);
  end if;
end $$;
