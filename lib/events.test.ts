import assert from "node:assert/strict";
import test from "node:test";
import { groupUpcomingEvents } from "./events.ts";
import type { CalendarEvent } from "./integrations";

const ev = (overrides: Partial<CalendarEvent> & { id: string; title: string; start: string }): CalendarEvent => ({
  end: overrides.start,
  all_day: false,
  calendar_name: "Work calendar",
  ...overrides,
});

test("G1 Events includes both timed and all-day events, sorted by day and time", () => {
  const groups = groupUpcomingEvents(
    [
      ev({ id: "1", title: "Project check-in", start: "2026-12-21T13:00:00-05:00" }),
      ev({ id: "2", title: "Team stand-up", start: "2026-12-21T09:00:00-05:00" }),
      ev({ id: "3", title: "Winter break", start: "2026-12-21", end: "2026-12-23", all_day: true, calendar_name: "Personal calendar" }),
      ev({ id: "4", title: "Yesterday event", start: "2026-12-20T10:00:00-05:00" }),
      ev({ id: "5", title: "Lunch with Alex", start: "2026-12-23T12:00:00-05:00", calendar_name: "Personal calendar" }),
    ],
    "2026-12-21",
    "2026-12-27",
    "2026-12-21",
  );

  assert.deepEqual(
    groups.map((g) => g.day),
    ["2026-12-21", "2026-12-22", "2026-12-23"],
  );
  assert.equal(groups[0].isToday, true);
  assert.deepEqual(
    groups[0].events.map((e) => [e.timeLabel, e.title]),
    [
      ["All day", "Winter break"],
      ["9:00 AM", "Team stand-up"],
      ["1:00 PM", "Project check-in"],
    ],
  );
  // Multi-day all-day event (exclusive end Dec 23) spans Dec 21 and Dec 22, not Dec 23.
  assert.deepEqual(
    groups[1].events.map((e) => e.title),
    ["Winter break"],
  );
  assert.deepEqual(
    groups[2].events.map((e) => e.title),
    ["Lunch with Alex"],
  );
});
