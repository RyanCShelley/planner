// Run with: node --experimental-strip-types --test lib/progress.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { daysBetween, headline, moves, score, smoothPath, windows } from "./progress.ts";

test("score blends only the signals that have data", () => {
  assert.equal(score({ done: 0 }), 0);
  assert.equal(score({ done: 8 }), 63);
  assert.equal(score({ done: 0, kept: [20, 20] }), 50, "disciplines all kept, no tasks");
  assert.equal(score({ done: 0, kept: [0, 0] }), 0, "no discipline days asked for: ignored");
  assert.equal(score({ done: 0, ratings: [3, 3] }), 50);
  assert.equal(score({ done: 0, ratings: [1, 1] }), 0);
});

test("a move of 3 or more is a direction; less is steady", () => {
  const [up, down, flat] = moves([
    { id: "a", name: "Faith", now: { done: 12 }, before: { done: 4 } },
    { id: "b", name: "Fortitude", now: { done: 2 }, before: { done: 6 } },
    { id: "c", name: "Family", now: { done: 5 }, before: { done: 5 } },
  ]);
  assert.equal(up.dir, "toward");
  assert.equal(down.dir, "away");
  assert.equal(flat.dir, "steady");
  assert.equal(flat.delta, 0);
});

test("headline: biggest shift, slowest to move, moving away", () => {
  const list = moves([
    { id: "a", name: "Faith", now: { done: 12 }, before: { done: 4 } },
    { id: "b", name: "Fortitude", now: { done: 2 }, before: { done: 6 } },
    { id: "c", name: "Family", now: { done: 6 }, before: { done: 5 } },
  ]);
  const h = headline(list);
  assert.equal(h.biggest?.name, "Faith");
  assert.equal(h.slowest?.name, "Family");
  assert.deepEqual(h.away.map((m) => m.name), ["Fortitude"]);
  assert.deepEqual(headline([]), { biggest: null, slowest: null, away: [] });
});

test("when nothing rose, the biggest shift is the biggest fall and it isn't listed twice", () => {
  const h = headline(moves([
    { id: "a", name: "A", now: { done: 1 }, before: { done: 9 } },
    { id: "b", name: "B", now: { done: 4 }, before: { done: 4 } },
  ]));
  assert.equal(h.biggest?.name, "A");
  assert.deepEqual(h.away, []);
});

test("windows are two back-to-back 28-day spans ending today", () => {
  const w = windows("2026-12-15");
  assert.deepEqual(w.now, ["2026-11-18", "2026-12-15"]);
  assert.deepEqual(w.before, ["2026-10-21", "2026-11-17"]);
  assert.equal(daysBetween("2026-11-18", "2026-12-15"), 27);
});

test("smoothPath closes a curve through every point", () => {
  const d = smoothPath([[0, -10], [10, 0], [0, 10], [-10, 0]]);
  assert.match(d, /^M0\.0,-10\.0 C/);
  assert.equal((d.match(/C/g) ?? []).length, 4);
  assert.ok(d.endsWith("Z"));
});
