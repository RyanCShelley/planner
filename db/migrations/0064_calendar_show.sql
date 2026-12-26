-- Pick which calendars show in helm. (Ryan, 2026-12-25). A calendar follows its tick in Google unless he says
-- otherwise here: 'calendar' hides one that is ticked there, 'show' brings in one that isn't.
alter table public.calendar_hides drop constraint calendar_hides_scope_check;
alter table public.calendar_hides add constraint calendar_hides_scope_check
  check (scope in ('event', 'series', 'calendar', 'show'));
