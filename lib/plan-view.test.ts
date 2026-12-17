// Run with: node --experimental-strip-types --test lib/plan-view.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { howText, pace, partRange, timeLeft, upNext, whenText } from "./plan-view.ts";
import type { Item } from "./types.ts";

const item = (title: string, extra: Partial<Item> = {}) =>
  ({ id: title, title, done_at: null, due_date: null, due_time: null, repeat: "never", repeat_days: null, est_min: null, spec: {}, ...extra }) as Item;

test("when: repeating actions show the cadence and time, dated ones the day", () => {
  assert.equal(whenText(item("a", { repeat: "daily", spec: { at: "19:00" } }), "2026-12-17"), "Every day · 7:00 PM");
  assert.equal(whenText(item("b", { due_date: "2026-12-17", due_time: "09:30:00" }), "2026-12-17"), "Today · 9:30 AM");
  assert.equal(whenText(item("c", { due_date: "2026-12-30" }), "2026-12-17"), "Wed, Dec 30");
  assert.equal(whenText(item("d", { done_at: "2026-12-03T15:00:00Z" }), "2026-12-17"), "Done Dec 3");
  assert.equal(whenText(item("e", { repeat: "days", repeat_days: [1, 3, 5] }), "2026-12-17"), "Mon/Wed/Fri");
});

test("how lists the details in plain words", () => {
  assert.deepEqual(howText(item("a", { est_min: 10, spec: { cue: "dinner", smallest: "one Psalm" } })), ["10 min", "right after dinner", "smallest: one Psalm"]);
  assert.deepEqual(howText(item("b")), []);
});

test("up next: open dated actions, soonest first", () => {
  const list = upNext([
    item("later", { due_date: "2027-01-01" }),
    item("done", { due_date: "2026-12-01", done_at: "2026-12-01T00:00:00Z" }),
    item("undated"),
    item("soon", { due_date: "2026-12-18" }),
    item("overdue", { due_date: "2026-12-10" }),
    item("x", { due_date: "2027-02-01" }),
  ]);
  assert.deepEqual(list.map((i) => i.title), ["overdue", "soon", "later"]);
});

test("part range spans first to last date", () => {
  assert.deepEqual(partRange([item("a", { due_date: "2027-01-05" }), item("b", { done_at: "2026-12-03T10:00:00Z" }), item("c")]), { from: "2026-12-03", to: "2027-01-05" });
  assert.equal(partRange([item("a")]), null);
});

test("pace compares musts done with time passed", () => {
  assert.deepEqual(pace("2026-12-01", "2027-03-31", "2026-12-31", 6, 11), { expected: 25, actual: 55, status: "ahead" });
  assert.equal(pace("2026-12-01", "2027-03-31", "2027-02-28", 2, 10)?.status, "behind");
  assert.equal(pace("2026-12-01", "2027-03-31", "2027-02-01", 5, 10)?.status, "on");
  assert.equal(pace(null, "2027-03-31", "2026-12-17", 1, 2), null);
  assert.equal(pace("2026-12-01", "2027-03-31", "2026-12-17", 0, 0), null);
});

test("time left", () => {
  assert.equal(timeLeft("2027-03-31", "2026-12-17"), "15 weeks left");
  assert.equal(timeLeft("2026-12-20", "2026-12-17"), "3 days left");
  assert.equal(timeLeft("2026-12-17", "2026-12-17"), "Due today");
});
