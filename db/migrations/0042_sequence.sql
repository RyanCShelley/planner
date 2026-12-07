-- Sort & sequence (Loom, 2026-12-07): a project's Massive Action Plan in order of operations.
-- Helm proposes Must or Maybe for each action, an order for the chunks and for the actions in each chunk,
-- and which action waits on which; Ryan reorders and approves. Nothing here sets a date.
--   items.maybe     on the project's Maybe shelf (kept, not deleted; out of the plan's order)
--   items.seq       place within its chunk (1, 2, ...); null until sequenced
--   items.waits_on  the action (same project) that has to be done first
--   projects.chunk_order  [{"name": chunk label, "why": one line}] in order; chunks not listed come after

alter table public.items
  add column maybe boolean not null default false,
  add column seq int,
  add column waits_on uuid references public.items on delete set null,
  add constraint items_waits_not_self check (waits_on is distinct from id);
create index items_waits_on on public.items (waits_on) where waits_on is not null;

alter table public.projects
  add column chunk_order jsonb not null default '[]'::jsonb,
  add constraint projects_chunk_order_array check (jsonb_typeof(chunk_order) = 'array');

-- An action can only wait on one of its owner's own actions in the same project (the foreign key skips RLS).
create or replace function public.item_waits_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.waits_on is not null and not exists (
    select 1 from public.items w
    where w.id = new.waits_on and w.user_id = new.user_id and w.project_id is not distinct from new.project_id
  ) then
    raise exception 'the action it waits on is not in this project' using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;
revoke execute on function public.item_waits_owner() from public, anon, authenticated;
create trigger item_waits_owner before insert or update of waits_on, project_id on public.items
  for each row execute function public.item_waits_owner();

-- Approve a plan in one step: the chunk order on the project, and must/maybe/seq/waits_on/chunk on its actions.
-- Runs as the caller, so row-level security limits it to their own project and actions.
create or replace function public.apply_sequence(p_project uuid, p_chunks jsonb, p_items jsonb)
returns void language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(p_chunks) <> 'array' or jsonb_typeof(p_items) <> 'array' then
    raise exception 'chunks and items must be arrays' using errcode = '22023';
  end if;
  update public.projects set chunk_order = p_chunks where id = p_project;
  if not found then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  -- Clear old links first so a new order never trips over a stale one.
  update public.items set waits_on = null
  where project_id = p_project and id in (select (x->>'id')::uuid from jsonb_array_elements(p_items) x);
  update public.items i set
    must = coalesce((x->>'must')::boolean, false),
    maybe = coalesce((x->>'maybe')::boolean, false),
    seq = (x->>'seq')::int,
    chunk = nullif(left(x->>'chunk', 80), ''),
    waits_on = nullif(x->>'waits_on', '')::uuid
  from jsonb_array_elements(p_items) x
  where i.id = (x->>'id')::uuid and i.project_id = p_project;
end $$;
revoke execute on function public.apply_sequence(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.apply_sequence(uuid, jsonb, jsonb) to authenticated;
