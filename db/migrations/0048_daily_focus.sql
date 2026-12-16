-- Helm hub redesign (Ryan, 2026-12-16): a one-line "Focus for the Day" at the top of /helm, kept per day.
alter table public.day_checkins
  add column daily_focus text check (char_length(daily_focus) <= 200);
