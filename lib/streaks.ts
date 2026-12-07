// Discipline streaks. Pure functions with no imports, so they run under `node --test` as well as in the app.
// Dates are YYYY-MM-DD in Ryan's local day. Weeks start on Monday.
//
// Rules (Ryan, 2026-12-01):
// - Only scheduled days count. Days a discipline isn't scheduled never break anything.
// - Today not done yet never breaks a streak.
// - Excused days (sick, travel) neither count nor break.
// - A missed scheduled day resets the current streak to 0 (Ryan, 2026-12-07); best keeps the longest run.
//   The "don't miss twice" nudge still shows after a miss.
// - "Times a week" disciplines count streaks in weeks: a week counts when it reaches the target.

export type Cadence = "daily" | "weekdays" | "days" | "weekly";
export type CheckStatus = "done" | "excused";
export type Rule = { cadence: Cadence; days: number[] | null; times_per_week: number | null; start_date: string };
export type Checks = ReadonlyMap<string, CheckStatus>;
/** What a day shows in the grid. */
export type DayState = "done" | "excused" | "missed" | "rest" | "open" | "today" | "future" | "before";
export type Streak = { current: number; best: number; unit: "day" | "week"; missedLast: boolean };

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const shift = (day: string, n: number) => {
  const d = parse(day);
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const dow = (day: string) => parse(day).getDay(); // 0 = Sunday
export const mondayOf = (day: string) => shift(day, -((dow(day) + 6) % 7));

/** Is this a day the discipline asks for? "Times a week" leaves every day open. */
export function isScheduled(rule: Rule, day: string) {
  const d = dow(day);
  switch (rule.cadence) {
    case "daily":
    case "weekly":
      return true;
    case "weekdays":
      return d >= 1 && d <= 5;
    case "days":
      return !!rule.days?.includes(d);
  }
}

export function dayState(rule: Rule, checks: Checks, day: string, today: string): DayState {
  const status = checks.get(day);
  if (status) return status;
  if (day > today) return "future";
  if (day < rule.start_date) return "before";
  if (!isScheduled(rule, day)) return "rest";
  if (day === today) return "today";
  return rule.cadence === "weekly" ? "open" : "missed";
}

/** Walks outcomes oldest first: "hit" adds one, "skip" changes nothing, "miss" resets the current run to 0. */
function run(outcomes: ("hit" | "miss" | "skip")[]) {
  let current = 0;
  let best = 0;
  let lastMissed = false;
  for (const o of outcomes) {
    if (o === "skip") continue;
    if (o === "hit") {
      current += 1;
      lastMissed = false;
    } else {
      current = 0;
      lastMissed = true;
    }
    best = Math.max(best, current);
  }
  return { current, best, lastMissed };
}

export function streak(rule: Rule, checks: Checks, today: string): Streak {
  if (rule.cadence === "weekly") return weeklyStreak(rule, checks, today);
  const outcomes: ("hit" | "miss" | "skip")[] = [];
  // Done days before the start date (backfilled) still count.
  const firstCheck = [...checks.keys()].sort()[0];
  const from = firstCheck && firstCheck < rule.start_date ? firstCheck : rule.start_date;
  for (let day = from; day <= today; day = shift(day, 1)) {
    const status = checks.get(day);
    if (status === "done") outcomes.push("hit");
    else if (status === "excused" || !isScheduled(rule, day) || day === today || day < rule.start_date) outcomes.push("skip");
    else outcomes.push("miss");
  }
  const r = run(outcomes);
  return { current: r.current, best: r.best, unit: "day", missedLast: r.lastMissed };
}

function weeklyStreak(rule: Rule, checks: Checks, today: string): Streak {
  const target = rule.times_per_week ?? 1;
  const thisWeek = mondayOf(today);
  const firstCheck = [...checks.keys()].sort()[0];
  const startWeek = mondayOf(firstCheck && firstCheck < rule.start_date ? firstCheck : rule.start_date);
  const outcomes: ("hit" | "miss" | "skip")[] = [];
  for (let week = startWeek; week <= thisWeek; week = shift(week, 7)) {
    let done = 0;
    let excused = false;
    for (let i = 0; i < 7; i++) {
      const s = checks.get(shift(week, i));
      if (s === "done") done += 1;
      if (s === "excused") excused = true;
    }
    if (done >= target) outcomes.push("hit");
    // The current week is still in play, the first week may be partial, and an excused day lets a week off.
    else if (week === thisWeek || week === mondayOf(rule.start_date) || excused) outcomes.push("skip");
    else outcomes.push("miss");
  }
  const r = run(outcomes);
  return { current: r.current, best: r.best, unit: "week", missedLast: r.lastMissed };
}

/** Done count and the scheduled days so far in a month (excused days and today-not-yet-done left out). */
export function monthRate(rule: Rule, checks: Checks, month: string, today: string) {
  let done = 0;
  let due = 0;
  for (let day = `${month}-01`; day.startsWith(month) && day <= today; day = shift(day, 1)) {
    const s = dayState(rule, checks, day, today);
    if (s === "done") done += 1;
    if (s === "done" || s === "missed") due += 1;
  }
  return { done, due };
}

export function daysInMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(y, m, 0).getDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

/** The next status when a day is tapped: none → done → excused → none. */
export const nextStatus = (s: CheckStatus | undefined): CheckStatus | null => (!s ? "done" : s === "done" ? "excused" : null);
