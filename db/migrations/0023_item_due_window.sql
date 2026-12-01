-- Week and month planning: "This week", "Next week", "This month" from the schedule picker.
-- The task leaves the Inbox with due_date set to the last day of that week (Mon–Sun) or month,
-- and due_window records that the date is a window, not a day, so rows can say "This week".
alter table public.items
  add column due_window text check (due_window in ('week', 'month'));

-- A window only holds while the date still marks its end (a Sunday for a week, the month's last day)
-- and no time or block is set. Any other move (drag, swipe, Today, Back to Inbox) turns it back into a
-- plain day, so no write path has to remember to clear it.
create or replace function public.items_fit_due_window()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.due_window is null then return new; end if;
  if new.due_date is null or new.due_time is not null or new.block_id is not null
     or (new.due_window = 'week' and extract(isodow from new.due_date) <> 7)
     or (new.due_window = 'month' and new.due_date <> (date_trunc('month', new.due_date) + interval '1 month - 1 day')::date) then
    new.due_window := null;
  end if;
  return new;
end;
$$;

create trigger items_fit_due_window
  before insert or update on public.items
  for each row execute function public.items_fit_due_window();
