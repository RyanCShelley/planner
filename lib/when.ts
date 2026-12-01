// The schedule picker's vocabulary: quick choices (Today, This week, Someday…) and the type-ahead parser.
// Dates are YYYY-MM-DD in the local day; weeks run Monday to Sunday, as everywhere else in Helm.
import { fmtTime, PARTS, toHours } from "./blocks";
import { addDays, dayLabel, nextMonday, today, weekStart } from "./dates";
import type { Block, Item } from "./types";

/** Everything a schedule choice can set on a task. */
export type When = {
  due_date: string | null;
  due_time: string | null;
  block_id: string | null;
  due_window: "week" | "month" | null;
  someday: boolean;
};

export const whenOf = (item: Pick<Item, "due_date" | "due_time" | "block_id" | "due_window" | "someday">): When => ({
  due_date: item.due_date,
  due_time: item.due_time,
  block_id: item.block_id,
  due_window: item.due_window ?? null,
  someday: !!item.someday,
});

const NONE: When = { due_date: null, due_time: null, block_id: null, due_window: null, someday: false };
export const onDate = (date: string, time: string | null = null): When => ({ ...NONE, due_date: date, due_time: time });
export const inWeek = (monday: string): When => ({ ...NONE, due_date: addDays(monday, 6), due_window: "week" });
export const inMonth = (iso: string): When => ({ ...NONE, due_date: monthEnd(iso), due_window: "month" });
export const inBlock = (block: Pick<Block, "id" | "date">): When => ({ ...NONE, due_date: block.date, block_id: block.id });
export const SOMEDAY_WHEN: When = { ...NONE, someday: true };
export const INBOX_WHEN: When = NONE;

const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];
const fromParts = (y: number, m: number, d: number) => {
  const dt = new Date(y, m - 1, d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};

export function monthEnd(iso: string) {
  const [y, m] = parts(iso);
  return fromParts(y, m + 1, 0);
}

/** ISO week number (W49). */
export function weekNumber(iso: string) {
  const [y, m, d] = parts(iso);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dow);
  const jan1 = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  return Math.ceil(((dt.getTime() - jan1.getTime()) / 86400000 + 1) / 7);
}

const short = (iso: string, opts: Intl.DateTimeFormatOptions) => {
  const [y, m, d] = parts(iso);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", opts);
};
export const weekday = (iso: string) => short(iso, { weekday: "short" });
export const monthName = (iso: string, long = false) => short(iso, { month: long ? "long" : "short" });

/** "Nov 30–Dec 6" or "Dec 7–13". */
export function weekRange(monday: string) {
  const sunday = addDays(monday, 6);
  const a = short(monday, { month: "short", day: "numeric" });
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7);
  return `${a}–${sameMonth ? Number(sunday.slice(8)) : short(sunday, { month: "short", day: "numeric" })}`;
}

/** How a row or chip names a planned window: "This week", "Next week", "Week of Dec 14", "December". */
export function windowLabel(window: "week" | "month", end: string) {
  const t = today();
  if (window === "month") return end.slice(0, 7) === t.slice(0, 7) ? "This month" : monthName(end, true);
  const monday = addDays(end, -6);
  if (monday === weekStart(t)) return "This week";
  if (monday === nextMonday(t)) return "Next week";
  return `Week of ${short(monday, { month: "short", day: "numeric" })}`;
}

/** The label for a task's schedule: "Someday", "This week", "Tomorrow · 3pm", "Deep work · Tue". */
export function whenLabel(when: When, blocks: Block[] = []) {
  if (when.someday && !when.due_date && !when.block_id) return "Someday";
  if (!when.due_date) return null;
  if (when.due_window) return windowLabel(when.due_window, when.due_date);
  const block = when.block_id ? blocks.find((b) => b.id === when.block_id) : undefined;
  if (block) return `${block.name} · ${dayLabel(block.date)}`;
  return `${dayLabel(when.due_date)}${when.due_time ? ` · ${fmtTime(toHours(when.due_time))}` : ""}`;
}

// --- ASAP: the next Focus Slot today that hasn't ended ---------------------------------------------

const blockStart = (b: Block) => (b.start_time ? toHours(b.start_time) : PARTS.find((p) => p.id === b.part_of_day)!.from);
const blockEnd = (b: Block) => (b.start_time ? toHours(b.start_time) + b.length_min / 60 : PARTS.find((p) => p.id === b.part_of_day)!.to);

export function nextSlot(blocks: Block[], now = new Date()) {
  const t = today();
  const hour = now.getHours() + now.getMinutes() / 60;
  return blocks
    .filter((b) => b.date === t && blockEnd(b) > hour)
    .sort((a, b) => blockStart(a) - blockStart(b))[0] ?? null;
}

export const slotTime = (b: Block) => (b.start_time ? fmtTime(toHours(b.start_time)) : PARTS.find((p) => p.id === b.part_of_day)!.label);

// --- Type-ahead -------------------------------------------------------------------------------------

export type Suggestion = { key: string; label: string; detail: string; when: When };

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Pulls a clock time out of the text: "3pm", "3:30 pm", "15:00", "at 9", "noon". */
function takeTime(text: string): { time: string | null; rest: string } {
  const named = text.match(/\b(noon|midnight)\b/);
  if (named) return { time: named[1] === "noon" ? "12:00" : "00:00", rest: text.replace(named[0], " ") };
  const m = text.match(/(?:\bat\s+)?\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)\b/) ?? text.match(/\b(?:at\s+)(\d{1,2})(?::(\d{2}))?\b/) ?? text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return { time: null, rest: text };
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ap = m[3]?.[0];
  if (ap === "p" && h < 12) h += 12;
  if (ap === "a" && h === 12) h = 0;
  // "at 7" with no am/pm means the next 7 a working person would mean: 7am–11am stay, 1–6 are afternoon.
  if (!ap && h >= 1 && h <= 6) h += 12;
  if (h > 23 || min > 59) return { time: null, rest: text };
  return { time: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`, rest: text.replace(m[0], " ") };
}

/** Pulls a day out of the text. Returns a When for windows (week, month) as well. */
function takeDay(text: string, t: string): { when: When | null; rest: string } {
  const rules: [RegExp, (m: RegExpMatchArray) => When | null][] = [
    [/\b(asap|now)\b/, () => onDate(t)],
    [/\b(today|tod|tonight|tdy)\b/, () => onDate(t)],
    [/\b(tomorrow|tmrw?|tmw|tom)\b/, () => onDate(addDays(t, 1))],
    [/\bthis week\b/, () => inWeek(weekStart(t))],
    [/\bnext week\b/, () => inWeek(nextMonday(t))],
    [/\bthis month\b/, () => inMonth(t)],
    [/\bnext month\b/, () => { const [y, m] = parts(t); return inMonth(fromParts(y, m + 1, 1)); }],
    [/\b(someday|some day|maybe|later)\b/, () => SOMEDAY_WHEN],
    [/\bin\s+(\d{1,3})\s*(d|days?|w|wks?|weeks?)\b/, (m) => onDate(addDays(t, Number(m[1]) * (m[2].startsWith("w") ? 7 : 1)))],
    [/\b(next\s+)?(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/, (m) => {
      const target = DAYS.indexOf(m[2]);
      const [y, mo, d] = parts(t);
      const dow = new Date(y, mo - 1, d).getDay();
      let ahead = (target - dow + 7) % 7 || 7;
      if (m[1] && ahead < 7) ahead += 7;
      return onDate(addDays(t, ahead));
    }],
    [/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => onDate(`${m[1]}-${m[2]}-${m[3]}`)],
    [/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => fixYear(Number(m[1]), Number(m[2]), m[3], t)],
    [/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/, (m) => fixYear(MONTHS.indexOf(m[1]) + 1, Number(m[2]), undefined, t)],
    [/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/, (m) => fixYear(MONTHS.indexOf(m[2]) + 1, Number(m[1]), undefined, t)],
  ];
  for (const [re, make] of rules) {
    const m = text.match(re);
    if (m) {
      const when = make(m);
      if (when) return { when, rest: text.replace(m[0], " ") };
    }
  }
  return { when: null, rest: text };
}

/** A month/day with no year means the next one that hasn't passed. */
function fixYear(month: number, day: number, year: string | undefined, t: string): When | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const [ty] = parts(t);
  let y = year ? Number(year.length === 2 ? `20${year}` : year) : ty;
  let iso = fromParts(y, month, day);
  if (Number(iso.slice(5, 7)) !== month) return null; // Feb 30
  if (!year && iso < t) iso = fromParts(++y, month, day);
  return onDate(iso);
}

/**
 * What the typed text could mean, best first: a parsed date (and time), and any Focus Slots whose
 * name matches. "fri 3pm", "dec 12", "in 2 weeks", "next week", "deep work".
 */
export function suggest(raw: string, blocks: Block[], t = today()): Suggestion[] {
  const text = raw.toLowerCase().trim();
  if (!text) return [];
  const out: Suggestion[] = [];
  const { time, rest } = takeTime(text);
  const { when, rest: left } = takeDay(rest, t);
  const leftover = left.replace(/\b(at|on|by|due|the)\b/g, " ").trim();
  if (when && !leftover) {
    const withTime = time && when.due_date && !when.due_window ? { ...when, due_time: `${time}:00` } : when;
    out.push({ key: "parsed", label: whenLabel(withTime) ?? "Someday", detail: withTime.due_date ? fullDate(withTime) : "", when: withTime });
  } else if (time && !leftover) {
    out.push({ key: "parsed", label: whenLabel(onDate(t, `${time}:00`))!, detail: fullDate(onDate(t)), when: onDate(t, `${time}:00`) });
  }
  const upcoming = blocks.filter((b) => b.date >= t);
  for (const b of upcoming.filter((b) => b.name.toLowerCase().includes(text)).slice(0, 4)) {
    out.push({ key: `slot-${b.id}`, label: b.name, detail: `${dayLabel(b.date)} · ${slotTime(b)}`, when: inBlock(b) });
  }
  return out;
}

const fullDate = (w: When) =>
  w.due_window ? (w.due_window === "week" ? `W${weekNumber(w.due_date!)}, ${weekRange(addDays(w.due_date!, -6))}` : monthName(w.due_date!, true))
    : short(w.due_date!, { weekday: "short", month: "short", day: "numeric", year: w.due_date!.slice(0, 4) === today().slice(0, 4) ? undefined : "numeric" });
