import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ART, artFor, artOf } from "./art.ts";
import { countLine, headline, todaysEvents, todayPlan } from "./today.ts";
import type { Item } from "./types.ts";
import type { CalendarEvent } from "./integrations.ts";

const TUE = "2026-12-22";
const SAT = "2026-12-26";
const item = (title: string, f: Partial<Item> = {}) => ({ id: title, title, due_date: null, done_at: null, created_at: "2026-12-01", ...f }) as Item;
const names = (list: Item[]) => list.map((i) => i.title);

test("Teamwork holds everything waiting to move, whatever its date, on weekdays only", () => {
  const items = [item("SOW", { work: true }), item("Audit", { work: true, due_date: "2027-01-10" }), item("Sent", { work: true, done_at: "x" })];
  assert.deepEqual(names(todayPlan(items, TUE).teamwork), ["Audit", "SOW"]);
  assert.deepEqual(todayPlan(items, SAT).teamwork, []);
});

test("Personal is today and late, never work, parked, tomorrow or a project idea", () => {
  const items = [
    item("Filters", { due_date: TUE }), item("Bill", { due_date: "2026-12-20" }), item("Tomorrow", { due_date: "2026-12-23" }),
    item("No date"), item("Work", { due_date: TUE, work: true }), item("Parked", { due_date: TUE, someday: true }), item("Idea", { due_date: TUE, idea: true }),
    item("Pick", { due_date: TUE, picked_for: TUE, pick_rank: 1 }),
  ];
  assert.deepEqual(names(todayPlan(items, TUE).personal), ["Pick", "Bill", "Filters"]);
});

test("the headline is his focus, then the first task, then nothing", () => {
  assert.equal(headline(" Ship it ", [item("Bill")]), "Ship it");
  assert.equal(headline("", [item("Bill")]), "Bill");
  assert.equal(headline(null, []), "");
});

test("events: only what has a time on that day and isn't declined, in order, once each", () => {
  const e = (title: string, start: string, more: Partial<CalendarEvent> = {}) => ({ id: title + start, title, start, end: start, all_day: false, ...more }) as CalendarEvent;
  const got = todaysEvents([
    e("Yesterday", "2026-12-21T16:00:00-05:00", { end: "2026-12-21T17:00:00-05:00" }),
    e("Late", "2026-12-22T15:00:00-05:00", { end: "2026-12-22T16:00:00-05:00" }),
    e("Early", "2026-12-22T14:00:00Z", { end: "2026-12-22T15:00:00Z" }),
    e("Early", "2026-12-22T09:00:00-05:00", { end: "2026-12-22T10:00:00-05:00" }),
    e("Tomorrow", "2026-12-23T09:00:00-05:00", { end: "2026-12-23T10:00:00-05:00" }),
    e("Home", TUE, { all_day: true }), e("Said no", "2026-12-22T16:00:00Z", { declined: true }),
    e("Trip", "2026-12-21T09:00:00-05:00", { end: "2026-12-23T09:00:00-05:00" }),
  ], TUE);
  assert.deepEqual(got.map((x) => x.title), ["Early", "Late"]);
});

test("counts, and a different picture each day and per screen slot", () => {
  assert.equal(countLine(1, 3), "1 task · 3 events");
  assert.equal(countLine(6, null), "6 tasks");
  assert.notEqual(artOf(TUE).name, artOf("2026-12-23").name);
  assert.equal(artOf(TUE).name, artOf(TUE).name);
  const slots = new Set(["today", "morning", "devotional", "wrap", "review"].map((s) => artFor(TUE, s as "today").name));
  assert.equal(slots.size, 5);
});

test("a dated subtask shows by itself, unless its main task is on today too", () => {
  const list = [item("Trip", { due_date: TUE }), item("Book", { parent_id: "Trip", due_date: TUE }), item("Call", { parent_id: "Later", due_date: TUE }),
    item("Later", { due_date: "2026-12-30" }), item("Work sub", { parent_id: "Work", work: true, due_date: TUE }), item("Work", { work: true })];
  const plan = todayPlan(list, TUE);
  assert.deepEqual(names(plan.personal), ["Trip", "Call"]);
  assert.deepEqual(names(plan.teamwork), ["Work"]);
});

test("every picture has its crop, its full version and a museum link", () => {
  for (const a of ART) {
    for (const f of [`${a.name}.jpg`, `full/${a.name}.jpg`]) assert.ok(existsSync(`public/brand/today/${f}`), f);
    assert.match(a.url, /^https:\/\/www\.(nga\.gov|metmuseum\.org)\//);
    assert.ok(a.story.length);
  }
});
