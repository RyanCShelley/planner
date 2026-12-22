import type { Item } from "./types";
import { withoutNested } from "./tasks-view.ts";
import type { CalendarEvent } from "./integrations";

// What goes on Today (Ryan, 2026-12-22): Teamwork = everything captured for work that still has to be moved,
// whatever its date, weekdays only. Personal = due today or late. Calendar = today's timed events, view only.

export const isWeekday = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return dow > 0 && dow < 6;
};

const listed = (i: Item) => !i.done_at && !i.someday && !i.maybe && !i.idea;

/** Today's top 3 first, then what is late, then by time. Hides Teamwork on weekends and configured days off (E4). */
export function todayPlan(items: Item[], day: string, dayOff = false) {
  const open = items.filter(listed);
  const rank = (i: Item) => (i.picked_for === day ? i.pick_rank ?? 9 : 9);
  const order = (a: Item, b: Item) =>
    rank(a) - rank(b) || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
    (a.due_time ?? "99").localeCompare(b.due_time ?? "99") || a.created_at.localeCompare(b.created_at);
  return {
    // A work subtask moves with its main task, so the group lists main tasks only.
    teamwork: !dayOff && isWeekday(day) ? open.filter((i) => i.work && !i.parent_id).sort(order) : [],
    personal: withoutNested(open.filter((i) => !i.work && ((!!i.due_date && i.due_date <= day) || i.picked_for === day))).sort(order),
  };
}

/** The card's headline: his focus for the day, or the first thing on the plan until he sets one. */
export const headline = (focus: string | null | undefined, personal: Item[]) => focus?.trim() || personal[0]?.title || "";

const DAY_MS = 86_400_000;

/** Meetings and anything else at a set time (Ryan, 2026-12-22): nothing that lasts all day. In time order, the same event on two calendars once. */
export function todaysEvents(events: CalendarEvent[]) {
  const seen = new Set<string>();
  return events
    .filter((e) => {
      if (e.all_day || e.declined || Date.parse(e.end) - Date.parse(e.start) >= DAY_MS) return false;
      const key = `${e.title}|${Date.parse(e.start)}`;
      return !seen.has(key) && !!seen.add(key);
    })
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

/** "6 tasks · 3 events"; events are left out until the calendar has answered. */
export function countLine(tasks: number, events: number | null) {
  const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  return [n(tasks, "task"), ...(events === null ? [] : [n(events, "event")])].join(" · ");
}
