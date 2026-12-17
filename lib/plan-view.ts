// The project's "My plan" page: what, when, how. Pure functions (type imports only) so they run under node --test.
import type { Item } from "./types";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const REPEAT: Record<string, string> = { daily: "Every day", weekdays: "Weekdays", weekly: "Weekly", biweekly: "Every other week", monthly: "Monthly" };

const parse = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
const dayNum = (iso: string) => Math.round(parse(iso).getTime() / 86400000);
const shift = (iso: string, n: number) => { const d = parse(iso); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** "06:30" or "06:30:00" -> "6:30 AM". */
export function clock(at: string) {
  const [h, m] = at.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "Today", "Tomorrow", "Wed, Dec 30". */
export function shortDay(iso: string, today: string) {
  if (iso === today) return "Today";
  if (iso === shift(today, 1)) return "Tomorrow";
  if (iso === shift(today, -1)) return "Yesterday";
  return parse(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** "Dec 30". */
export const monthDay = (iso: string) => parse(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function repeatText(i: Pick<Item, "repeat" | "repeat_days">) {
  if (i.repeat === "days") return (i.repeat_days ?? []).map((d) => WD[d]).join("/");
  return REPEAT[i.repeat] ?? "";
}

const timeOf = (i: Item) => i.spec?.at || i.due_time || "";

/** When: "Every day · 7:00 PM", "Wed, Dec 30 · 9:00 AM", "Done Dec 3", or "No date yet". */
export function whenText(i: Item, today: string) {
  if (i.done_at) return `Done ${monthDay(i.done_at.slice(0, 10))}`;
  const t = timeOf(i) ? clock(timeOf(i)) : "";
  if (i.repeat !== "never") return [repeatText(i), t].filter(Boolean).join(" · ");
  if (!i.due_date) return "No date yet";
  return [shortDay(i.due_date, today), t].filter(Boolean).join(" · ");
}

/** How: the action's details in plain words. */
export function howText(i: Item): string[] {
  const s = i.spec ?? {};
  return [
    i.est_min ? `${i.est_min} min` : "",
    s.cue ? `right after ${s.cue}` : "",
    s.how_often ?? "",
    s.smallest ? `smallest: ${s.smallest}` : "",
    s.done_when ? `done when: ${s.done_when}` : "",
    s.first_move ? `first move: ${s.first_move}` : "",
    s.for_what ? `for: ${s.for_what}` : "",
    s.then_next ? `then: ${s.then_next}` : "",
  ].filter(Boolean);
}

/** A part's dates: its first and last action dates (done ones by the day they were done). */
export function partRange(items: Item[]): { from: string; to: string } | null {
  const days = items.map((i) => (i.done_at ? i.done_at.slice(0, 10) : i.due_date)).filter((d): d is string => !!d).sort();
  return days.length ? { from: days[0], to: days[days.length - 1] } : null;
}

/** The next few open, dated actions, soonest first (overdue ones lead). */
export function upNext(items: Item[], n = 3): Item[] {
  return items
    .filter((i) => !i.done_at && !!i.due_date)
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!) || timeOf(a).localeCompare(timeOf(b)) || a.title.localeCompare(b.title))
    .slice(0, n);
}

export type Pace = { expected: number; actual: number; status: "ahead" | "on" | "behind" };

/**
 * Where you should be today: the share of the time from start to by-when that has passed, against the share of
 * Musts done. Within 10 points counts as on pace. Null without a start, a by-when date or any Musts.
 */
export function pace(start: string | null, by: string | null, today: string, done: number, total: number): Pace | null {
  if (!start || !by || !total || by <= start) return null;
  const expected = Math.min(100, Math.max(0, Math.round(((dayNum(today) - dayNum(start)) / (dayNum(by) - dayNum(start))) * 100)));
  const actual = Math.round((done / total) * 100);
  return { expected, actual, status: actual >= expected + 10 ? "ahead" : actual >= expected - 10 ? "on" : "behind" };
}

/** "15 weeks left", "4 days left", "Due today", "2 weeks past". */
export function timeLeft(by: string, today: string) {
  const days = dayNum(by) - dayNum(today);
  if (days === 0) return "Due today";
  const abs = Math.abs(days);
  const [n, unit] = abs >= 14 ? [Math.round(abs / 7), "week"] : [abs, "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"} ${days > 0 ? "left" : "past"}`;
}

/** The last seven days ending today, oldest first. */
export const lastWeek = (today: string) => Array.from({ length: 7 }, (_, k) => shift(today, k - 6));
