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
