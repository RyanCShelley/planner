// Run with: node --experimental-strip-types --test lib/project-timeline.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildProjectBatches, buildTimelineGrid, formatSpan, suggestTimelineDates } from "./project-timeline.ts";
import type { Item } from "./types.ts";

const item = (id: string, title: string, extra: Partial<Item> = {}): Item =>
  ({
    id,
    title,
    notes: null,
    area_id: "a1",
    project_id: "p1",
    goal_id: "g1",
    role_id: null,
    block_id: null,
    due_date: null,
    due_time: null,
    repeat: "never",
    repeat_days: null,
    leverage: null,
    priority: null,
    must: false,
    maybe: false,
    idea: false,
    done_at: null,
    created_at: `2026-12-20T09:0${id}:00Z`,
    ...extra,
  }) as Item;

test("buildProjectBatches groups Must and Maybe batches in chunk_order and computes spans", () => {
  const items = [
    item("1", "Map modules", { chunk: "Understand", due_date: "2027-01-04" }),
    item("2", "Trace capture", { chunk: "Understand", due_date: "2027-01-05" }),
    item("3", "Add tests", { chunk: "Protect", due_date: "2027-01-06" }),
    item("4", "Polish empty state", { chunk: "Polish", maybe: true }),
    item("5", "Loose idea", { idea: true }),
  ];
  const { batches, ungrouped } = buildProjectBatches(
    { chunk_order: [{ name: "Understand" }, { name: "Protect" }, { name: "Polish" }] },
    items,
  );
  assert.deepEqual(batches.map((b) => [b.name, b.isMaybe, b.startDate, b.endDate]), [
    ["Understand", false, "2027-01-04", "2027-01-05"],
    ["Protect", false, "2027-01-06", "2027-01-06"],
    ["Polish", true, null, null],
  ]);
  assert.deepEqual(ungrouped.map((i) => i.title), ["Loose idea"]);
});

test("suggestTimelineDates schedules unscheduled Musts on weekdays within finish_date and skips Maybes", () => {
  const items = [
    item("1", "Step 1", { chunk: "Phase 1" }),
    item("2", "Step 2", { chunk: "Phase 1" }),
    item("3", "Step 3", { chunk: "Phase 2" }),
    item("4", "Parked", { chunk: "Phase 3", maybe: true }),
  ];
  const suggested = suggestTimelineDates(
    items,
    { chunk_order: [{ name: "Phase 1" }, { name: "Phase 2" }], finish_date: "2027-01-08" },
    "2027-01-01",
  );
  assert.equal(Object.keys(suggested).length, 3);
  assert.equal(suggested["4"], undefined);
  for (const d of Object.values(suggested)) {
    assert.ok(d > "2027-01-01" && d <= "2027-01-08", `date ${d} out of window`);
  }
});

test("buildTimelineGrid builds a 5-day workweek with accurate column spans", () => {
  const items = [
    item("1", "Map", { chunk: "Understand", due_date: "2027-01-04" }),
    item("2", "Trace", { chunk: "Understand", due_date: "2027-01-05" }),
    item("3", "Test", { chunk: "Protect", due_date: "2027-01-06" }),
    item("4", "Verify", { chunk: "Protect", due_date: "2027-01-08" }),
  ];
  const { batches } = buildProjectBatches(
    { chunk_order: [{ name: "Understand" }, { name: "Protect" }] },
    items,
  );
  const grid = buildTimelineGrid(batches, "2027-01-01");
  assert.equal(grid.columns.length, 5);
  assert.equal(grid.headerSpan, "Jan 4–8, 2027");
  assert.equal(grid.bars[0].startCol, 0);
  assert.equal(grid.bars[0].spanCols, 2);
  assert.equal(grid.bars[1].startCol, 2);
  assert.equal(grid.bars[1].spanCols, 3);
  assert.equal(formatSpan("2027-01-04", "2027-01-08", true), "Jan 4–8, 2027");
});
