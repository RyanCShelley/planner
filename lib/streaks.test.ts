// Run with: node --experimental-strip-types --test lib/streaks.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayState, monthRate, nextStatus, streak, type CheckStatus, type Rule } from "./streaks.ts";

const daily: Rule = { cadence: "daily", days: null, times_per_week: null, start_date: "2026-11-01" };
const checks = (done: string[], excused: string[] = []) =>
  new Map<string, CheckStatus>([...done.map((d) => [d, "done"] as const), ...excused.map((d) => [d, "excused"] as const)]);
const range = (from: number, to: number, month = "2026-11") =>
  Array.from({ length: to - from + 1 }, (_, i) => `${month}-${String(from + i).padStart(2, "0")}`);

test("counts consecutive done days", () => {
  const s = streak(daily, checks(range(1, 10)), "2026-11-10");
  assert.deepEqual(s, { current: 10, best: 10, unit: "day", missedLast: false });
});

test("today not done yet never breaks the streak", () => {
  assert.equal(streak(daily, checks(range(1, 9)), "2026-11-10").current, 9);
});

test("one missed day resets the streak and flags the nudge", () => {
  const s = streak(daily, checks(range(1, 8)), "2026-11-10"); // missed the 9th, today (10th) open
  assert.equal(s.current, 0);
  assert.equal(s.best, 8);
  assert.equal(s.missedLast, true);
  const after = streak(daily, checks([...range(1, 8), "2026-11-10"]), "2026-11-10");
  assert.equal(after.current, 1);
  assert.equal(after.best, 8);
  assert.equal(after.missedLast, false);
});

test("a gap in the middle: current is the run since the miss, best is the longest run", () => {
  // Ryan's report: done 1-4, missed the 5th, done 6-7, today (8th) open. Was showing 6.
  const s = streak(daily, checks([...range(1, 4), ...range(6, 7)]), "2026-11-08");
  assert.equal(s.current, 2);
  assert.equal(s.best, 4);
  assert.equal(s.missedLast, false);
  // Same history once today is checked.
  assert.equal(streak(daily, checks([...range(1, 4), ...range(6, 8)]), "2026-11-08").current, 3);
});

test("two misses in a row reset to zero but keep the best", () => {
  const s = streak(daily, checks([...range(1, 7), "2026-11-10"]), "2026-11-10"); // missed 8th and 9th
  assert.equal(s.current, 1);
  assert.equal(s.best, 7);
});

test("a set-day discipline only breaks on its own days (Wednesday-only)", () => {
  const wed: Rule = { ...daily, cadence: "days", days: [3], start_date: "2026-11-04" }; // Nov 4, 11, 18, 25 are Wednesdays
  // Every Wednesday done; the days in between never break it, today (Mon 30th) is not scheduled.
  assert.equal(streak(wed, checks(["2026-11-04", "2026-11-11", "2026-11-18", "2026-11-25"]), "2026-11-30").current, 4);
  // Missed Wednesday the 18th: resets, then the 25th starts a new run.
  const s = streak(wed, checks(["2026-11-04", "2026-11-11", "2026-11-25"]), "2026-11-30");
  assert.equal(s.current, 1);
  assert.equal(s.best, 2);
  // Today is Wednesday and not yet done: no break.
  assert.equal(streak(wed, checks(["2026-11-04", "2026-11-11", "2026-11-18"]), "2026-11-25").current, 3);
});

test("excused days neither count nor break", () => {
  const s = streak(daily, checks(["2026-11-01", "2026-11-04"], ["2026-11-02", "2026-11-03"]), "2026-11-04");
  assert.equal(s.current, 2);
  assert.equal(s.missedLast, false);
});

test("unscheduled days are ignored (weekdays and set days)", () => {
  const weekdays: Rule = { ...daily, cadence: "weekdays" };
  // Nov 2026: 6th is Fri, 9th is Mon. Weekend 7th/8th unscheduled.
  assert.equal(streak(weekdays, checks(["2026-11-05", "2026-11-06", "2026-11-09"]), "2026-11-09").current, 3);
  const mwf: Rule = { ...daily, cadence: "days", days: [1, 3, 5] };
  assert.equal(dayState(mwf, new Map(), "2026-11-03", "2026-11-10"), "rest"); // Tuesday
  assert.equal(dayState(mwf, new Map(), "2026-11-04", "2026-11-10"), "missed"); // Wednesday
});

test("days before the start date are not misses", () => {
  const late: Rule = { ...daily, start_date: "2026-11-20" };
  assert.equal(dayState(late, new Map(), "2026-11-10", "2026-11-22"), "before");
  assert.equal(streak(late, checks(["2026-11-20", "2026-11-21"]), "2026-11-22").current, 2);
});

test("times a week counts weeks that hit the target", () => {
  const weekly: Rule = { cadence: "weekly", days: null, times_per_week: 3, start_date: "2026-11-02" }; // a Monday
  const done = ["2026-11-02", "2026-11-04", "2026-11-06", "2026-11-09", "2026-11-11", "2026-11-13", "2026-11-16"];
  const s = streak(weekly, checks(done), "2026-11-17");
  assert.equal(s.unit, "week");
  assert.equal(s.current, 2); // the current week (1 of 3 so far) is still in play
  // One short week resets it (the week of Nov 16 ended with 1 of 3).
  const short = streak(weekly, checks(done), "2026-11-24");
  assert.equal(short.current, 0);
  assert.equal(short.best, 2);
  assert.equal(short.missedLast, true);
  const later = streak(weekly, checks(done), "2026-12-01");
  assert.equal(later.current, 0);
  assert.equal(later.best, 2);
  assert.equal(dayState(weekly, new Map(), "2026-11-03", "2026-11-17"), "open");
});

test("month rate leaves out excused days and today", () => {
  const r = monthRate(daily, checks(range(1, 8), ["2026-11-09"]), "2026-11", "2026-11-10");
  assert.deepEqual(r, { done: 8, due: 8 });
});

test("tapping cycles done, excused, clear", () => {
  assert.equal(nextStatus(undefined), "done");
  assert.equal(nextStatus("done"), "excused");
  assert.equal(nextStatus("excused"), null);
});
