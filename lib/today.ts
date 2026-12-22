import type { Item } from "./types";
import { withoutNested } from "./tasks-view.ts";
import type { CalendarEvent } from "./integrations";

// What goes on Today (Ryan, 2026-12-22): Teamwork = everything captured for work that still has to be moved,
// whatever its date, weekdays only. Personal = due today or late. Calendar = today's events, view only.

export const isWeekday = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return dow > 0 && dow < 6;
};

const listed = (i: Item) => !i.done_at && !i.someday && !i.maybe && !i.idea;

/** Today's top 3 first, then what is late, then by time. */
export function todayPlan(items: Item[], day: string) {
  const open = items.filter(listed);
  const rank = (i: Item) => (i.picked_for === day ? i.pick_rank ?? 9 : 9);
  const order = (a: Item, b: Item) =>
    rank(a) - rank(b) || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
    (a.due_time ?? "99").localeCompare(b.due_time ?? "99") || a.created_at.localeCompare(b.created_at);
  return {
    // A work subtask moves with its main task, so the group lists main tasks only.
    teamwork: isWeekday(day) ? open.filter((i) => i.work && !i.parent_id).sort(order) : [],
    personal: withoutNested(open.filter((i) => !i.work && ((!!i.due_date && i.due_date <= day) || i.picked_for === day))).sort(order),
  };
}

/** The card's headline: his focus for the day, or the first thing on the plan until he sets one. */
export const headline = (focus: string | null | undefined, personal: Item[]) => focus?.trim() || personal[0]?.title || "";

/** All-day events first, then by time; the same event on two calendars shows once. */
export function todaysEvents(events: CalendarEvent[]) {
  const seen = new Set<string>();
  return [...events]
    .filter((e) => {
      const key = `${e.title}|${e.start}`;
      return !seen.has(key) && !!seen.add(key);
    })
    .sort((a, b) => Number(b.all_day) - Number(a.all_day) || Date.parse(a.start) - Date.parse(b.start));
}

/** "6 tasks · 3 events"; events are left out until the calendar has answered. */
export function countLine(tasks: number, events: number | null) {
  const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  return [n(tasks, "task"), ...(events === null ? [] : [n(events, "event")])].join(" · ");
}

export type TodayArt = { src: string; portrait?: boolean; focus?: string };

/** Open-access art by museum object number, cropped and tinted blue, a new piece each day (Ryan: the men who inspire him, the sea and old ships). */
export const ART: TodayArt[] = [
  { src: "/brand/today/ships.jpg", focus: "50% 55%" }, // Van de Velde, ships in a gale: NGA 112264
  { src: "/brand/today/paul.jpg", portrait: true, focus: "50% 25%" }, // Rembrandt, Paul: NGA 1198
  { src: "/brand/today/captain.jpg", portrait: true, focus: "50% 20%" }, // Sheffield, sea captain: NGA 50303
  { src: "/brand/today/galilee.jpg", focus: "50% 45%" }, // Tintoretto circle, Christ at the Sea of Galilee, mirrored: NGA 41637
  { src: "/brand/today/lee.jpg", portrait: true, focus: "50% 20%" }, // Brady, Robert E. Lee: Met 286582
  { src: "/brand/today/david.jpg", portrait: true, focus: "50% 15%" }, // Castagno, David: NGA 1145
  { src: "/brand/today/philosopher.jpg", portrait: true, focus: "50% 25%" }, // Rembrandt, philosopher: NGA 1205
];

export function artOf(day: string): TodayArt {
  const [y, m, d] = day.split("-").map(Number);
  return ART[Math.round(Date.UTC(y, m - 1, d) / 86_400_000) % ART.length];
}
