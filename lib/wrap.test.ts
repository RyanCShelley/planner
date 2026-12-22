// Run with: node --experimental-strip-types --test lib/wrap.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectHolidayEvent, isDayOff, isInDaysOff, nextWorkday } from "./days-off.ts";
import { dayTotalCount, defaultRescheduleDate, rescheduleChoices } from "./wrap.ts";
import { todayPlan } from "./today.ts";
import { score } from "./progress.ts";
import type { DayOff, Item } from "./types.ts";

const off = (start_date: string, end_date = start_date, label = "Holiday"): DayOff => ({
  id: `${start_date}-${end_date}`,
  start_date,
  end_date,
  label,
  created_at: "2026-12-01T00:00:00Z",
});

test("E3: dayTotalCount sums tasks finished, Teamwork moves, and disciplines (never events)", () => {
  const res = dayTotalCount({ tasksFinished: 6, teamworkMoves: 2, disciplinesKept: 2 });
  assert.equal(res.total, 10);
  assert.equal(res.summaryLine, "6 tasks finished · 2 Teamwork moves · 2 disciplines");

  const one = dayTotalCount({ tasksFinished: 1, teamworkMoves: 1, disciplinesKept: 1 });
  assert.equal(one.total, 3);
  assert.equal(one.summaryLine, "1 task finished · 1 Teamwork move · 1 discipline");
});

test("E4: days off covers ranges, weekends, and nextWorkday skips both", () => {
  const list = [off("2026-12-25", "2026-12-25", "Christmas")];
  assert.ok(isInDaysOff("2026-12-25", list));
  assert.equal(isInDaysOff("2026-12-24", list), null);
  assert.equal(isDayOff("2026-12-24", list), false); // Thursday
  assert.equal(isDayOff("2026-12-25", list), true); // Configured holiday
  assert.equal(isDayOff("2026-12-26", list), true); // Saturday
  // Next workday after Thu Dec 24 skips Fri Christmas + Sat/Sun -> Mon Dec 28
  assert.equal(nextWorkday("2026-12-24", list), "2026-12-28");
});

test("E4: detectHolidayEvent flags holiday/vacation/PTO on that day and ignores tomorrow or declined", () => {
  assert.equal(
    detectHolidayEvent([
      { title: "Team sync", start: "2026-12-22T10:00:00-05:00", end: "2026-12-22T11:00:00-05:00", all_day: false, declined: false },
      { title: "Christmas Day", start: "2026-12-22", end: "2026-12-23", all_day: true, declined: true },
      { title: "Christmas Eve Holiday", start: "2026-12-24", end: "2026-12-25", all_day: true, declined: false },
    ], "2026-12-22"),
    null,
  );
  const found = detectHolidayEvent([
    { title: "Weekly sync", start: "2026-12-22T10:00:00-05:00", end: "2026-12-22T11:00:00-05:00", all_day: false, declined: false },
    { title: "Family Vacation", start: "2026-12-22", end: "2026-12-25", all_day: true, declined: false },
  ], "2026-12-22");
  assert.equal(found?.title, "Family Vacation");

  const calHoliday = detectHolidayEvent([
    { title: "Boxing Day", calendar_name: "Holidays in United States", start: "2026-12-26", end: "2026-12-27", all_day: true, declined: false },
  ], "2026-12-26");
  assert.equal(calHoliday?.title, "Boxing Day");
});

test("E4: todayPlan hides Teamwork on a configured day off even on a weekday", () => {
  const workItem = {
    id: "w1",
    title: "Client follow-up",
    work: true,
    due_date: "2026-12-22",
    done_at: null,
    created_at: "2026-12-22T09:00:00Z",
  } as Item;
  const personalItem = {
    id: "p1",
    title: "Take out the trash",
    work: false,
    due_date: "2026-12-22",
    done_at: null,
    created_at: "2026-12-22T09:00:00Z",
  } as Item;
  assert.equal(todayPlan([workItem, personalItem], "2026-12-22", false).teamwork.length, 1);
  assert.equal(todayPlan([workItem, personalItem], "2026-12-22", true).teamwork.length, 0);
  assert.equal(todayPlan([workItem, personalItem], "2026-12-22", true).personal.length, 1);
});

test("E1: defaultRescheduleDate spreads overflow and skips days off", () => {
  const list = [off("2026-12-23", "2026-12-23", "PTO")];
  assert.equal(defaultRescheduleDate(0, "2026-12-22", list), "2026-12-24");
  assert.equal(defaultRescheduleDate(2, "2026-12-22", list), "2026-12-25");
  const choices = rescheduleChoices("2026-12-22", list);
  assert.ok(choices.some((c) => c.value === "2026-12-24"));
  assert.ok(!choices.some((c) => c.value === "2026-12-23"));
  assert.ok(choices.some((c) => c.value === "undated"));
});

test("E2: progress score supports both legacy 1-3 and new 1-5 area ratings", () => {
  const legacyGood = score({ done: 0, ratings: [3, 3] });
  const fiveMax = score({ done: 0, ratings: [5, 5], ratingScale: 5 });
  assert.equal(legacyGood, 50);
  assert.equal(fiveMax, 50);
  const fiveMid = score({ done: 0, ratings: [3, 3], ratingScale: 5 });
  assert.equal(fiveMid, 25);
});
