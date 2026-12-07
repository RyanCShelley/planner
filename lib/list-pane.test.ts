// Run with: node --experimental-strip-types --test lib/list-pane.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PANE, MIN_CALENDAR, MIN_LIST, dragTo, fitWidth, nudge, parsePane } from "./list-pane.ts";

test("the list never squeezes the calendar below its minimum", () => {
  assert.equal(fitWidth(900, 1200), 1200 - MIN_CALENDAR);
  assert.equal(fitWidth(100, 1200), MIN_LIST);
  assert.equal(fitWidth(500, 1200), 500);
});

test("an unmeasured split keeps the stored width", () => {
  assert.equal(fitWidth(700, 0), 700);
});

test("a narrow window still shows the list at its minimum", () => {
  assert.equal(fitWidth(500, 700), MIN_LIST);
});

test("dragging far left tucks the list away and remembers the last width", () => {
  assert.deepEqual(dragTo(120, 1200, { width: 560, collapsed: false }), { width: 560, collapsed: true });
});

test("dragging from tucked away reopens at the drag point", () => {
  assert.deepEqual(dragTo(450, 1200, { width: 560, collapsed: true }), { width: 450, collapsed: false });
  assert.deepEqual(dragTo(260, 1200, { width: 560, collapsed: true }), { width: MIN_LIST, collapsed: false });
});

test("arrow keys nudge, tuck at the minimum, and reopen", () => {
  assert.deepEqual(nudge({ width: 500, collapsed: false }, 1, 1200), { width: 532, collapsed: false });
  assert.deepEqual(nudge({ width: MIN_LIST, collapsed: false }, -1, 1200), { width: MIN_LIST, collapsed: true });
  assert.deepEqual(nudge({ width: 500, collapsed: true }, 1, 1200), { width: 500, collapsed: false });
  assert.deepEqual(nudge({ width: 500, collapsed: true }, -1, 1200), { width: 500, collapsed: true });
});

test("stored values are read defensively", () => {
  assert.deepEqual(parsePane(null), DEFAULT_PANE);
  assert.deepEqual(parsePane("not json"), DEFAULT_PANE);
  assert.deepEqual(parsePane('{"width":610.4,"collapsed":true}'), { width: 610, collapsed: true });
  assert.deepEqual(parsePane('{"width":"x"}'), DEFAULT_PANE);
  assert.deepEqual(parsePane('{"width":10}'), { width: MIN_LIST, collapsed: false });
});
