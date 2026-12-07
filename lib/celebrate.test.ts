// Run with: node --experimental-strip-types --test lib/celebrate.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { daysBetween, needAges, nudgeLine, rankMenu, sizeFor, staleNeed, streakKey, streakMark, type MenuItem } from "./celebrate.ts";

const now = new Date("2026-12-06T20:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

test("each win offers the size Ryan picked for it", () => {
  assert.equal(sizeFor("three"), null);
  assert.equal(sizeFor("streak"), "S");
  assert.equal(sizeFor("milestone"), "M");
  assert.equal(sizeFor("project"), "L");
  assert.equal(sizeFor("goal"), "L");
});

test("a streak earns a celebration only on 7, 30 and 100", () => {
  assert.equal(streakMark(6), null);
  assert.equal(streakMark(7), 7);
  assert.equal(streakMark(8), null);
  assert.equal(streakMark(30), 30);
  assert.equal(streakMark(100), 100);
  assert.equal(streakKey("d1", 7, "2026-12-06"), "d1:7:2026-12-06");
});

test("need ages use the latest picked celebration and ignore unpicked wins", () => {
  const ages = needAges([
    { need: "connection", celebrated_at: ago(30) },
    { need: "connection", celebrated_at: ago(3) },
    { need: "growth", celebrated_at: ago(20) },
    { need: "variety", celebrated_at: null },
    { need: null, celebrated_at: ago(1) },
  ], now);
  assert.equal(ages.connection, 3);
  assert.equal(ages.growth, 20);
  assert.equal(ages.variety, null);
  assert.equal(ages.certainty, null);
});

test("the stale need is a never-fed one first, else the oldest", () => {
  const fed = { certainty: 2, variety: 5, significance: 1, connection: 21, growth: 3, contribution: 9 };
  assert.deepEqual(staleNeed(fed), { need: "connection", days: 21 });
  assert.deepEqual(staleNeed({ ...fed, growth: null }), { need: "growth", days: null });
});

test("the nudge speaks up after two weeks, or for a need never fed", () => {
  const fresh = { certainty: 2, variety: 5, significance: 1, connection: 13, growth: 3, contribution: 9 };
  assert.equal(nudgeLine(fresh), null);
  assert.deepEqual(nudgeLine({ ...fresh, connection: 21 }), { need: "connection", text: "Nothing has fed Connection in 3 weeks." });
  assert.deepEqual(nudgeLine({ ...fresh, contribution: null }), { need: "contribution", text: "Contribution hasn't had a celebration yet." });
});

test("the menu puts the win's size first, then the hungriest need", () => {
  const menu: MenuItem[] = [
    { id: "a", title: "Shoes", need: "growth", size: "M", sort: 1 },
    { id: "b", title: "Breakfast", need: "connection", size: "M", sort: 1 },
    { id: "c", title: "Weekend away", need: "connection", size: "L", sort: 2 },
    { id: "d", title: "Recipe", need: "variety", size: "S", sort: 1 },
  ];
  const ages = { certainty: 1, variety: 40, significance: 1, connection: 21, growth: 2, contribution: 1 };
  assert.deepEqual(rankMenu(menu, "M", ages).map((m) => m.id), ["b", "a", "d", "c"]);
  assert.deepEqual(rankMenu(menu, "L", ages).map((m) => m.id), ["c", "d", "b", "a"]);
});

test("days between counts both ends", () => {
  assert.equal(daysBetween("2026-09-14", "2026-12-06"), 84);
  assert.equal(daysBetween("2026-12-06", "2026-12-06"), 1);
});
