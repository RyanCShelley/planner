// Pure helpers for G1 (Events page: upcoming Google Calendar by day, view only, all-day events included).
import { addDays } from "./dates.ts";
import type { CalendarEvent } from "./integrations";

export type EventRow = {
  id: string;
  title: string;
  timeLabel: string;
  calendarName: string;
  allDay: boolean;
  declined: boolean;
  sortKey: string;
};

export type EventDayGroup = {
  day: string;
  heading: string;
  isToday: boolean;
  events: EventRow[];
};

const dayDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** "MONDAY, DEC 21" */
export function formatEventDayHeading(iso: string): string {
  return dayDate(iso)
    .toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })
    .toUpperCase();
}

/** Format an ISO timestamp in America/New_York as "9:00 AM" (falls back to local clock if no offset). */
export function formatEventClock(startIso: string): string {
  const parsed = new Date(startIso);
  if (Number.isNaN(parsed.getTime())) return "";
  try {
    return parsed.toLocaleTimeString("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return parsed.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
}

/** Extract YYYY-MM-DD in America/New_York for timed events, or literal YYYY-MM-DD for all-day events. */
function eventDayIso(iso: string, allDay: boolean): string | null {
  if (!iso) return null;
  if (allDay || /^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso.slice(0, 10);
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  try {
    return parsed.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  } catch {
    return iso.slice(0, 10);
  }
}

/**
 * Group upcoming calendar events by day in `[fromDay, toDay]`.
 * Unlike Today's shorter list, Events includes EVERY event — all-day entries too.
 * Multi-day all-day events appear on each day they span (Google Calendar uses an exclusive end date).
 */
export function groupUpcomingEvents(
  events: CalendarEvent[],
  fromDay: string,
  toDay: string,
  todayIso = fromDay,
): EventDayGroup[] {
  const byDay = new Map<string, Map<string, EventRow>>();

  const add = (day: string, row: EventRow) => {
    if (day < fromDay || day > toDay) return;
    let bucket = byDay.get(day);
    if (!bucket) {
      bucket = new Map();
      byDay.set(day, bucket);
    }
    if (!bucket.has(row.id)) bucket.set(row.id, row);
  };

  for (const ev of events) {
    const startDay = eventDayIso(ev.start, ev.all_day);
    if (!startDay) continue;

    const row: EventRow = {
      id: ev.id,
      title: ev.title || "(No title)",
      timeLabel: ev.all_day ? "All day" : formatEventClock(ev.start),
      calendarName: ev.calendar_name || "Calendar",
      allDay: Boolean(ev.all_day),
      declined: Boolean(ev.declined),
      sortKey: ev.all_day ? `0-${ev.title}` : `1-${ev.start}-${ev.title}`,
    };

    if (ev.all_day) {
      const endDay = eventDayIso(ev.end, true);
      // Google Calendar all-day end dates are exclusive (e.g. start=2026-12-25, end=2026-12-26 -> Dec 25 only).
      const lastDay = endDay && endDay > startDay ? addDays(endDay, -1) : startDay;
      let cur = startDay < fromDay ? fromDay : startDay;
      const cap = lastDay > toDay ? toDay : lastDay;
      for (let i = 0; i < 31 && cur <= cap; i++) {
        add(cur, row);
        cur = addDays(cur, 1);
      }
    } else {
      add(startDay, row);
    }
  }

  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, map]) => ({
      day,
      heading: formatEventDayHeading(day),
      isToday: day === todayIso,
      events: [...map.values()].sort((a, b) => a.sortKey.localeCompare(b.sortKey)),
    }));
}
