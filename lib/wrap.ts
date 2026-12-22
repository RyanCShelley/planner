import { upcomingWorkdays } from "./days-off.ts";
import type { DayOff } from "./types";

export type DayTotal = {
  total: number;
  tasksFinished: number;
  teamworkMoves: number;
  disciplinesKept: number;
  summaryLine: string;
};

/**
 * E3: The day's total is tasks finished + tasks moved to Teamwork + disciplines kept today.
 * Calendar events do not count.
 */
export function dayTotalCount({
  tasksFinished,
  teamworkMoves,
  disciplinesKept,
}: {
  tasksFinished: number;
  teamworkMoves: number;
  disciplinesKept: number;
}): DayTotal {
  const t = Math.max(0, Math.floor(tasksFinished));
  const m = Math.max(0, Math.floor(teamworkMoves));
  const d = Math.max(0, Math.floor(disciplinesKept));
  const total = t + m + d;
  const parts = [
    `${t} ${t === 1 ? "task" : "tasks"} finished`,
    `${m} Teamwork ${m === 1 ? "move" : "moves"}`,
    `${d} ${d === 1 ? "discipline" : "disciplines"}`,
  ];
  return {
    total,
    tasksFinished: t,
    teamworkMoves: m,
    disciplinesKept: d,
    summaryLine: parts.join(" · "),
  };
}

/** Deterministic fallback reschedule date for unfinished task at `index`, skipping weekends & days off. */
export function defaultRescheduleDate(index: number, day: string, daysOff: DayOff[]): string {
  const workdays = upcomingWorkdays(day, daysOff, 5);
  return workdays[Math.min(Math.floor(index / 2), workdays.length - 1)];
}

/** Friendly short date label for Wrap dropdowns, e.g. "Wed, Dec 23". */
export function formatWrapDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** Uppercase long header date for Wrap step 3, e.g. "WEDNESDAY, DEC 23". */
export function formatFocusDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d)
    .toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })
    .toUpperCase();
}

export type RescheduleChoice = { value: string; label: string };

/** Dropdown options for Workday wrap Step 1 reschedule selector (compact "Wed, Dec 23" labels). */
export function rescheduleChoices(day: string, daysOff: DayOff[], extraDate?: string | null): RescheduleChoice[] {
  const workdays = upcomingWorkdays(day, daysOff, 5);
  const dates = new Set(workdays);
  if (extraDate && /^\d{4}-\d{2}-\d{2}$/.test(extraDate) && extraDate > day) {
    dates.add(extraDate);
  }
  const sorted = [...dates].sort();
  return [
    ...sorted.map((d) => ({
      value: d,
      label: formatWrapDate(d),
    })),
    { value: "undated", label: "No date" },
    { value: "drop", label: "Drop task" },
  ];
}
