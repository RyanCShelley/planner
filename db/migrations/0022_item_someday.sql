-- Someday / Maybe: a task parked on purpose. It leaves the Inbox and waits in the Weekly Review's
-- Someday / Maybe step. It only counts while the task is unscheduled; giving it a day or a block
-- puts it back in play without clearing anything else.
alter table public.items
  add column someday boolean not null default false;
