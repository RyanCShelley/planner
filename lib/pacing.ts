// Goal pacing (B4) and weekly rhythm (B5). Pure functions so the rules are easy to read and tune.
import { addDays, toISO, weekStart } from "./dates";

/** How far milestones may trail or lead time used and still read "On pace". Tune here. */
export const PACE_BAND = 0.1;

const DAY = 86_400_000;
const utc = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Share of the start → target span already used, 0..1. Null without a target date. */
export function timeUsed(start: string, target: string | null, on: string): number | null {
  if (!target) return null;
  const span = (utc(target) - utc(start)) / DAY;
  if (span <= 0) return 1;
  return Math.min(1, Math.max(0, (utc(on) - utc(start)) / DAY / span));
}

export type PaceRead = "Ahead of pace" | "On pace" | "Behind pace" | "No target date" | null;

/** Compares milestones done against time used. Null when there are no milestones to compare. */
export function paceRead(done: number, total: number, used: number | null): PaceRead {
  if (used === null) return "No target date";
  if (total === 0) return null;
  const diff = done / total - used;
  if (diff > PACE_BAND) return "Ahead of pace";
  if (diff < -PACE_BAND) return "Behind pace";
  return "On pace";
}

export type WeekState = "on target" | "frozen" | "in progress" | "not reached";
export type Week = { start: string; count: number; state: WeekState };

/** The last five Monday-to-Sunday weeks, oldest first, ending with the current one. */
export function lastFiveWeeks(today: string): string[] {
  const current = weekStart(today);
  return [-28, -21, -14, -7, 0].map((n) => addDays(current, n));
}

/** Each week's completions against the target. A frozen week never counts against you. */
export function weekStates(weeks: string[], completedAt: string[], target: number, frozen: Set<string>, today: string): Week[] {
  const current = weekStart(today);
  const local = completedAt.map((at) => toISO(new Date(at)));
  return weeks.map((start) => {
    const end = addDays(start, 6);
    const count = local.filter((day) => day >= start && day <= end).length;
    const state: WeekState = count >= target ? "on target" : frozen.has(start) ? "frozen" : start === current ? "in progress" : "not reached";
    return { start, count, state };
  });
}

/** One freeze per goal per calendar month; a week belongs to the month its Monday falls in. */
export const FREEZES_PER_MONTH = 1;
export function freezesLeft(frozen: string[], today: string): number {
  const month = today.slice(0, 7);
  return Math.max(0, FREEZES_PER_MONTH - frozen.filter((week) => week.slice(0, 7) === month).length);
}

/** Whether another week in that week's month can still be frozen. */
export function canFreeze(week: string, frozen: string[]): boolean {
  return frozen.filter((w) => w.slice(0, 7) === week.slice(0, 7)).length < FREEZES_PER_MONTH;
}
