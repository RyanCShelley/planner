import assert from "node:assert/strict";
import { test } from "node:test";
import { buildWidgetSnapshot } from "./widget-sync.ts";

test("buildWidgetSnapshot counts due today & late, puts must-dos first, and excludes done/work/ideas", () => {
  const snap = buildWidgetSnapshot({
    day: "2026-12-24",
    focus: "Finish gifts and enjoy Christmas Eve",
    nowIso: "2026-12-24T13:00:00Z",
    items: [
      { id: "1", title: "Regular afternoon task", due_date: "2026-12-24", due_time: "15:00", done_at: null, someday: false, maybe: false, idea: false, work: false, must: false, parent_id: null },
      { id: "2", title: "Flagged morning task", due_date: "2026-12-24", due_time: "09:00", done_at: null, someday: false, maybe: false, idea: false, work: false, must: true, parent_id: null },
      { id: "3", title: "Early timed task", due_date: "2026-12-24", due_time: "10:00", done_at: null, someday: false, maybe: false, idea: false, work: false, must: false, parent_id: null },
      { id: "4", title: "Fourth task today", due_date: "2026-12-24", due_time: null, done_at: null, someday: false, maybe: false, idea: false, work: false, must: false, parent_id: null },
      { id: "5", title: "Overdue item", due_date: "2026-12-20", due_time: null, done_at: null, someday: false, maybe: false, idea: false, work: false, must: false, parent_id: null },
      { id: "6", title: "Work item", due_date: "2026-12-24", due_time: null, done_at: null, someday: false, maybe: false, idea: false, work: true, must: false, parent_id: null },
      { id: "7", title: "Completed item", due_date: "2026-12-24", due_time: null, done_at: "2026-12-24T08:00:00Z", someday: false, maybe: false, idea: false, work: false, must: false, parent_id: null },
    ],
  });

  assert.equal(snap.day, "2026-12-24");
  assert.equal(snap.focus, "Finish gifts and enjoy Christmas Eve");
  assert.equal(snap.dueTodayCount, 4);
  assert.equal(snap.lateCount, 1);
  assert.deepEqual(
    snap.topTasks.map((t) => t.id),
    ["2", "3", "1"],
  );
  assert.equal(snap.topTasks[0].dueTime, "09:00");
  assert.equal(snap.topTasks[0].must, true);
});
