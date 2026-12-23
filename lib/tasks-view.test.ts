// Run with: node --experimental-strip-types --test lib/tasks-view.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_VIEW, factsLine, groupByAreas, groupByHome, homeOf, isListed, matchesSmartFilter, selectionFromParams, smartCounts, suggestBatch, tasksForSelection, viewFromShow, viewTasks } from "./tasks-view.ts";
import type { Area, Item, Project } from "./types.ts";

let n = 0;
const item = (title: string, extra: Partial<Item> = {}) =>
  ({ id: title, title, created_at: `2026-12-15T10:00:${String(n++).padStart(2, "0")}Z`, done_at: null, due_date: null, due_time: null,
    block_id: null, project_id: null, goal_id: null, area_id: null, chunk: null, someday: false, maybe: false, seq: null, ...extra }) as Item;
const project = (id: string, title: string, parts: string[] = []) =>
  ({ id, title, chunk_order: parts.map((name) => ({ name })) }) as unknown as Project;
const area = (id: string, name: string) => ({ id, name }) as Area;

const TODAY = "2026-12-16"; // a Wednesday
const MON = "2026-12-14";
const ids = (list: Item[]) => list.map((i) => i.id);

test("listed: open, not parked in Someday or on a Maybe shelf", () => {
  assert.equal(isListed(item("a")), true);
  assert.equal(isListed(item("b", { done_at: "x" })), false);
  assert.equal(isListed(item("c", { someday: true })), false);
  assert.equal(isListed(item("d", { maybe: true })), false);
});

test("what shows: Today and This week hold what's late, a day is exact, soonest first", () => {
  const list = [item("none"), item("next", { due_date: "2026-12-22" }), item("sun", { due_date: "2026-12-20" }), item("late", { due_date: "2026-12-11" })];
  const see = (v: Partial<typeof DEFAULT_VIEW>) => ids(viewTasks(list, { ...DEFAULT_VIEW, ...v }, TODAY, MON));
  assert.deepEqual(see({}), ["late", "sun", "next", "none"]);
  assert.deepEqual(see({ show: "today" }), ["late"]);
  assert.deepEqual(see({ show: "week" }), ["late", "sun"]);
  assert.deepEqual(see({ show: "day", day: "2026-12-22" }), ["next"]);
  assert.deepEqual(see({ show: "nodate" }), ["none"]);
  assert.deepEqual(see({ q: "LAT" }), ["late"]);
});

test("a dated subtask is listed by itself only where its main task isn't", () => {
  const list = [item("trip", { due_date: "2026-12-30" }), item("book", { parent_id: "trip", due_date: TODAY })];
  assert.deepEqual(ids(viewTasks(list, DEFAULT_VIEW, TODAY, MON)), ["trip"]);
  assert.deepEqual(ids(viewTasks(list, { ...DEFAULT_VIEW, show: "today" }, TODAY, MON)), ["book"]);
});

test("links from other pages map onto what shows", () => {
  assert.equal(viewFromShow("overdue", TODAY)?.show, "today");
  assert.deepEqual([viewFromShow("tomorrow", TODAY)?.show, viewFromShow("tomorrow", TODAY)?.day], ["day", "2026-12-17"]);
  assert.equal(viewFromShow("next7", TODAY)?.show, "week");
  assert.equal(viewFromShow("nodate", TODAY)?.show, "nodate");
  assert.equal(viewFromShow("bogus", TODAY), null);
});

test("areas in his order; General comes last and takes tasks with no area; empty areas are left out", () => {
  const areas = [area("gen", "General"), area("faith", "Faith"), area("fam", "Family"), area("fort", "Fortitude")];
  const groups = groupByAreas([item("dinner", { area_id: "fam" }), item("loose"), item("read", { area_id: "faith" }), item("chore", { area_id: "gen" })], areas);
  assert.deepEqual(groups.map((g) => [g.name, ids(g.items)]), [["Faith", ["read"]], ["Family", ["dinner"]], ["General", ["loose", "chore"]]]);
  assert.deepEqual(groupByAreas([item("loose")], [area("faith", "Faith")]).map((g) => g.name), ["General"], "also without a General area");
});

test("Helm's line counts late, due today and waiting for Teamwork", () => {
  assert.equal(factsLine([], TODAY), "No open tasks. Add one whenever you're ready.");
  assert.equal(factsLine([item("a")], TODAY), "Nothing is late or due today.");
  assert.equal(factsLine([item("a", { due_date: TODAY })], TODAY), "1 is due today.");
  assert.equal(factsLine([item("a", { due_date: "2026-12-01" }), item("b", { due_date: "2026-12-02" }), item("c", { due_date: TODAY }), item("d", { work: true })], TODAY),
    "2 are late, 1 is due today, and 1 is waiting to move to Teamwork.");
  assert.equal(factsLine([item("d", { work: true })], TODAY), "Nothing is late or due today and 1 is waiting to move to Teamwork.");
});

const B = [
  { id: "home", name: "Home & Errands", subtitle: null, color: "#009E91", sort_order: 1 },
  { id: "family", name: "Family", subtitle: "Husband · Father", color: "#8063BC", sort_order: 2 },
];
const P = [project("book", "Book: AI Model Drift", ["Outline", "Draft"])];

test("a task's home: project (own or its goal's) wins, then batch, else Unbatched", () => {
  const goals = [{ id: "g", project_id: "book" }];
  assert.equal(homeOf(item("a", { project_id: "book", batch_id: "home" }), goals, P, B), "p:book");
  assert.equal(homeOf(item("b", { goal_id: "g" }), goals, P, B), "p:book");
  assert.equal(homeOf(item("c", { batch_id: "home" }), goals, P, B), "b:home");
  assert.equal(homeOf(item("d", { batch_id: "deleted" }), goals, P, B), "unbatched");
  assert.equal(homeOf(item("e"), goals, P, B), "unbatched");
});

test("by batch and project: batches in his order, projects with their parts, Unbatched last", () => {
  const items = [item("loose"), item("fam", { batch_id: "family" }), item("h2", { batch_id: "home", due_date: "2026-12-18" }),
    item("h1", { batch_id: "home", due_date: "2026-12-17" }), item("write", { project_id: "book", chunk: "Draft" }), item("ch", { project_id: "book" })];
  const g = groupByHome(items, { goals: [], projects: P, batches: B });
  assert.deepEqual(g.map((x) => x.name), ["Home & Errands", "Family", "Book: AI Model Drift", "Unbatched"]);
  assert.deepEqual(ids(g[0].parts[0].items), ["h1", "h2"]);
  assert.deepEqual(g[2].parts.map((p) => p.label), ["", "Part 2 · Draft"]);
});

test("the typing hint learns from where tasks already sit", () => {
  const items = [item("Replace furnace filter", { batch_id: "home" }), item("Date night with wife", { batch_id: "family" })];
  assert.equal(suggestBatch("Order furnace filters", items, B), "home");
  assert.equal(suggestBatch("Plan date night", items, B), "family");
  assert.equal(suggestBatch("Zzz", items, B), null);
});

test("Apple Reminders smart filters and counts (Today, Scheduled, All, Flagged, Urgent, Recurring)", () => {
  const items = [
    item("late", { due_date: "2026-12-10" }),
    item("today", { due_date: TODAY, must: true }),
    item("future", { due_date: "2026-12-20", repeat: "weekly" }),
    item("flagged_nodate", { must: true }),
    item("urgent_p1", { priority: 1 }),
    item("plain"),
    item("sub_of_today", { parent_id: "today", due_date: TODAY }),
  ];

  const c = smartCounts(items, TODAY);
  assert.deepEqual(c, {
    today: 2, // late + today (subtask nested under today isn't double counted)
    scheduled: 3, // late + today + future
    all: 6, // 6 top-level tasks
    flagged: 2, // today + flagged_nodate
    urgent: 2, // late + urgent_p1
    recurring: 1, // future
  });

  assert.equal(matchesSmartFilter(items[0], "urgent", TODAY), true);
  assert.equal(matchesSmartFilter(items[2], "recurring", TODAY), true);
  assert.deepEqual(selectionFromParams("today", null), { kind: "smart", filter: "today" });
  assert.deepEqual(selectionFromParams("nodate", null), { kind: "nodate" });
  assert.deepEqual(selectionFromParams(null, "week"), { kind: "week" });

  const inHome = tasksForSelection(
    [item("h1", { batch_id: "home" }), item("f1", { batch_id: "family" })],
    { kind: "batch", id: "home" },
    TODAY,
    "",
    { goals: [], projects: P, batches: B },
  );
  assert.deepEqual(ids(inHome), ["h1"]);
});
