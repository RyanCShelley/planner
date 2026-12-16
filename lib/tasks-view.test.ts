// Run with: node --experimental-strip-types --test lib/tasks-view.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { filterCounts, groupTasks, inFilter, isListed } from "./tasks-view.ts";
import type { Item, Project } from "./types.ts";

let n = 0;
const item = (title: string, extra: Partial<Item> = {}) =>
  ({ id: title, title, created_at: `2026-12-15T10:00:${String(n++).padStart(2, "0")}Z`, done_at: null, due_date: null, due_time: null,
    block_id: null, project_id: null, goal_id: null, chunk: null, someday: false, maybe: false, seq: null, ...extra }) as Item;
const project = (id: string, title: string, parts: string[] = []) =>
  ({ id, title, chunk_order: parts.map((name) => ({ name })) }) as unknown as Project;

const TODAY = "2026-12-16"; // a Wednesday
const MON = "2026-12-14";

test("filters by when it's due", () => {
  const t = item("t", { due_date: TODAY });
  const late = item("late", { due_date: "2026-12-11" });
  const sun = item("sun", { due_date: "2026-12-20" });
  const nextTue = item("nextTue", { due_date: "2026-12-22" });
  const undated = item("undated", { project_id: "p" });
  const all = [t, late, sun, nextTue, undated];
  assert.deepEqual(all.filter((i) => inFilter(i, "today", TODAY, MON)).map((i) => i.id), ["t", "late"], "today includes overdue");
  assert.deepEqual(all.filter((i) => inFilter(i, "tomorrow", TODAY, MON)).map((i) => i.id), []);
  assert.deepEqual(all.filter((i) => inFilter(i, "nodate", TODAY, MON)).map((i) => i.id), ["undated"]);
  assert.deepEqual(all.filter((i) => inFilter(i, "overdue", TODAY, MON)).map((i) => i.id), ["late"]);
  assert.deepEqual(all.filter((i) => inFilter(i, "week", TODAY, MON)).map((i) => i.id), ["t", "sun"]);
  assert.deepEqual(all.filter((i) => inFilter(i, "next7", TODAY, MON)).map((i) => i.id), ["t", "sun", "nextTue"]);
  assert.equal(filterCounts(all, TODAY, MON).all, 5);
});

test("Someday, Maybe-shelf and done tasks aren't listed; an undated capture is", () => {
  assert.equal(isListed(item("capture")), true);
  assert.equal(isListed(item("parked", { due_date: TODAY, someday: true })), false);
  assert.equal(isListed(item("shelf", { project_id: "p", maybe: true })), false);
  assert.equal(isListed(item("done", { due_date: TODAY, done_at: "x" })), false);
  assert.equal(isListed(item("undated project action", { project_id: "p" })), true);
  assert.equal(isListed(item("dated loose task", { due_date: TODAY })), true);
});

test("groups by project, parts in the approved order, loose tasks last", () => {
  const cabin = project("p1", "Cabin", ["Plan", "Demo", "Plumbing"]);
  const bible = project("p2", "Bible");
  const items = [
    item("pex", { project_id: "p1", chunk: "Plumbing", due_date: "2026-12-18" }),
    item("dumpster", { project_id: "p1", chunk: "Demo", due_date: "2026-12-19" }),
    item("quotes", { project_id: "p1", chunk: "Demo", due_date: TODAY }),
    item("misc", { project_id: "p1" }),
    item("plan jan", { goal_id: "g2", due_date: "2026-12-17" }),
    item("registration", { due_date: "2026-12-15" }),
  ];
  const groups = groupTasks(items, [cabin, bible], [{ id: "g2", project_id: "p2" }]);
  assert.deepEqual(groups.map((g) => g.project?.title ?? "none"), ["Cabin", "Bible", "none"]);
  assert.deepEqual(groups[0].parts.map((p) => p.label), ["", "Part 2 · Demo", "Part 3 · Plumbing"]);
  assert.deepEqual(groups[0].parts[1].items.map((i) => i.id), ["quotes", "dumpster"], "soonest due first");
  assert.equal(groups[0].count, 4);
  assert.equal(groups[1].parts[0].items[0].id, "plan jan", "a goal's task joins its project");
});

// --- Batches (2026-12-16) ---
import { filterCount, groupForList, homeOf, inWhen, showsTopThree, suggestBatch, summaryCounts, viewTasks, whenFromShow, DEFAULT_VIEW } from "./tasks-view.ts";

const B = [
  { id: "home", name: "Home & Errands", subtitle: null, color: "#009E91", sort_order: 1 },
  { id: "family", name: "Family", subtitle: "Husband · Father", color: "#8063BC", sort_order: 2 },
];
const P = [project("book", "Book: AI Model Drift")];

test("a task's home: project (own or its goal's) wins, then batch, else Unbatched", () => {
  const goals = [{ id: "g", project_id: "book" }];
  assert.equal(homeOf(item("a", { project_id: "book", batch_id: "home" }), goals, P, B), "p:book");
  assert.equal(homeOf(item("b", { goal_id: "g" }), goals, P, B), "p:book");
  assert.equal(homeOf(item("c", { batch_id: "home" }), goals, P, B), "b:home");
  assert.equal(homeOf(item("d", { batch_id: "deleted" }), goals, P, B), "unbatched");
  assert.equal(homeOf(item("e"), goals, P, B), "unbatched");
});

test("When: Today includes overdue, This week runs to Sunday, Unbatched ignores dates", () => {
  const late = item("late", { due_date: "2026-12-11" });
  const sun = item("sun", { due_date: "2026-12-20" });
  const next = item("next", { due_date: "2026-12-22" });
  const none = item("none");
  const pick = (w: Parameters<typeof inWhen>[1], home = "b:x") => [late, sun, next, none].filter((i) => inWhen(i, w, TODAY, MON, home)).map((i) => i.id);
  assert.deepEqual(pick("today"), ["late"]);
  assert.deepEqual(pick("week"), ["late", "sun"]);
  assert.deepEqual(pick("all"), ["late", "sun", "next", "none"]);
  assert.deepEqual(pick("unbatched", "unbatched"), ["late", "sun", "next", "none"]);
  assert.deepEqual(pick("unbatched", "b:x"), []);
});

test("old ?show= links map onto When", () => {
  assert.equal(whenFromShow("overdue"), "today");
  assert.equal(whenFromShow("next7"), "week");
  assert.equal(whenFromShow("nodate"), "all");
  assert.equal(whenFromShow("bogus"), null);
});

test("view: batch filter, Today's top 3 only, search; Top 3 shows only on an unnarrowed Today", () => {
  const items = [item("Lights on the house", { due_date: TODAY, batch_id: "home" }), item("Hockey game", { due_date: TODAY, batch_id: "family" }),
    item("Outline chapter", { due_date: TODAY, project_id: "book" }), item("Done", { due_date: TODAY, done_at: "x" })];
  const c = { today: TODAY, monday: MON, goals: [], projects: P, batches: B, picked: new Set(["Hockey game"]) };
  assert.deepEqual(viewTasks(items, DEFAULT_VIEW, c).map((i) => i.id), ["Lights on the house", "Hockey game", "Outline chapter"]);
  assert.deepEqual(viewTasks(items, { ...DEFAULT_VIEW, group: "b:home" }, c).map((i) => i.id), ["Lights on the house"]);
  assert.deepEqual(viewTasks(items, { ...DEFAULT_VIEW, three: true }, c).map((i) => i.id), ["Hockey game"]);
  assert.deepEqual(viewTasks(items, { ...DEFAULT_VIEW, q: "CHAPTER" }, c).map((i) => i.id), ["Outline chapter"]);
  assert.equal(showsTopThree(DEFAULT_VIEW), true);
  assert.equal(showsTopThree({ ...DEFAULT_VIEW, when: "all", three: true }), true);
  assert.equal(showsTopThree({ ...DEFAULT_VIEW, group: "b:home" }), false);
  assert.equal(showsTopThree({ ...DEFAULT_VIEW, when: "week" }), false);
  assert.equal(filterCount(DEFAULT_VIEW), 1);
  assert.equal(filterCount({ when: "all", group: "", three: false, q: "x" }), 0);
  assert.deepEqual(summaryCounts(items, c), { today: 3, three: 1, unbatched: 0, all: 3 });
});

test("groups: batches in his order, projects A–Z, Unbatched last; Today's top 3 first floats picks", () => {
  const items = [item("loose"), item("fam", { batch_id: "family" }), item("h2", { batch_id: "home", due_date: "2026-12-18" }),
    item("h1", { batch_id: "home", due_date: "2026-12-17" }), item("ch", { project_id: "book" })];
  const c = { today: TODAY, monday: MON, goals: [], projects: P, batches: B, picked: new Set<string>(), areas: [], ranks: new Map([["h2", 1]]) };
  const g = groupForList(items, "group", c);
  assert.deepEqual(g.map((x) => x.name), ["Home & Errands", "Family", "Book: AI Model Drift", "Unbatched"]);
  assert.deepEqual(g[0].parts[0].items.map((i) => i.id), ["h1", "h2"]);
  assert.deepEqual(groupForList(items, "three", c)[0].parts[0].items.map((i) => i.id), ["h2", "h1"]);
  assert.equal(groupForList(items, "due", c)[0].name, "Home & Errands");
});

test("the typing hint learns from where tasks already sit", () => {
  const items = [item("Replace furnace filter", { batch_id: "home" }), item("Date night with wife", { batch_id: "family" })];
  assert.equal(suggestBatch("Order furnace filters", items, B), "home");
  assert.equal(suggestBatch("Plan date night", items, B), "family");
  assert.equal(suggestBatch("Family photos", items, B), "family");
  assert.equal(suggestBatch("xyz", items, B), null);
});

test("a picked day shows only tasks due that day", () => {
  const a = { id: "a", due_date: "2026-12-17" } as unknown as Parameters<typeof inWhen>[0];
  const b = { id: "b", due_date: "2026-12-16" } as unknown as Parameters<typeof inWhen>[0];
  assert.equal(inWhen(a, "day", "2026-12-16", "2026-12-14", "b:x", "2026-12-17"), true);
  assert.equal(inWhen(b, "day", "2026-12-16", "2026-12-14", "b:x", "2026-12-17"), false);
});
