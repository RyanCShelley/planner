-- Actions can sit under one milestone of their goal. Helm asks before ticking a milestone, so nothing auto-completes here.
alter table public.items
  add column milestone_id uuid references public.milestones on delete set null;
create index items_milestone on public.items (milestone_id) where milestone_id is not null;

-- A task can only point at one of its owner's own milestones (the foreign key alone skips row-level security).
create or replace function public.item_milestone_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.milestone_id is not null and not exists (
    select 1 from public.milestones m where m.id = new.milestone_id and m.user_id = new.user_id
  ) then
    raise exception 'milestone not found' using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;
revoke execute on function public.item_milestone_owner() from public, anon, authenticated;
create trigger item_milestone_owner before insert or update of milestone_id on public.items
  for each row execute function public.item_milestone_owner();
