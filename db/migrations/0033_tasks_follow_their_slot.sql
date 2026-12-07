-- A task put in a slot takes the slot's day (and loses any time of its own or Someday flag), however it
-- got there: drag, the slot card's "Attach", or batching in the new-slot card. When a slot moves to another
-- day, its open tasks move with it. Done here so no write path has to remember.
create or replace function public.items_follow_block()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  slot_date date;
begin
  if new.block_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.block_id is not distinct from old.block_id then return new; end if;
  select b.date into slot_date from public.blocks b where b.id = new.block_id;
  if slot_date is not null then
    new.due_date := slot_date;
    new.due_time := null;
    new.someday := false;
  end if;
  return new;
end;
$$;

create trigger items_follow_block
  before insert or update of block_id on public.items
  for each row execute function public.items_follow_block();

create or replace function public.blocks_carry_items()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.items set due_date = new.date
   where block_id = new.id and done_at is null and due_date is distinct from new.date;
  return null;
end;
$$;

create trigger blocks_carry_items
  after update of date on public.blocks
  for each row when (old.date is distinct from new.date)
  execute function public.blocks_carry_items();
