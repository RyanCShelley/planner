import { test } from "node:test";
import assert from "node:assert/strict";
import { dragTimes, isDrag } from "./calendar-drag.ts";

const H = 64; // px per hour, as on the grid

test("moving keeps the length and snaps to 15 minutes", () => {
  assert.deepEqual(dragTimes("move", 8 * 60, 9 * 60, H, H), { startMin: 9 * 60, endMin: 10 * 60 }); // 8 -> 9
  assert.deepEqual(dragTimes("move", 8 * 60, 9 * 60, 20, H), { startMin: 8 * 60 + 15, endMin: 9 * 60 + 15 }); // ~19 min -> 15
  assert.deepEqual(dragTimes("move", 8 * 60, 9 * 60, -H * 2, H), { startMin: 6 * 60, endMin: 7 * 60 });
});

test("moving stays inside the day", () => {
  assert.deepEqual(dragTimes("move", 60, 120, -H * 5, H), { startMin: 0, endMin: 60 });
  assert.deepEqual(dragTimes("move", 22 * 60, 23 * 60, H * 5, H), { startMin: 23 * 60, endMin: 24 * 60 });
});

test("pulling the bottom edge makes it longer or shorter, never under 15 minutes", () => {
  assert.deepEqual(dragTimes("resize", 8 * 60, 9 * 60, H / 2, H), { startMin: 8 * 60, endMin: 9 * 60 + 30 });
  assert.deepEqual(dragTimes("resize", 8 * 60, 9 * 60, -H / 2, H), { startMin: 8 * 60, endMin: 8 * 60 + 30 });
  assert.deepEqual(dragTimes("resize", 8 * 60, 9 * 60, -H * 3, H), { startMin: 8 * 60, endMin: 8 * 60 + 15 });
});

test("a tiny wobble is still a click", () => {
  assert.equal(isDrag(1, 2), false);
  assert.equal(isDrag(0, 6), true);
});
