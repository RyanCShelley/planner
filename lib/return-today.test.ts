// Run with: node --experimental-strip-types --test lib/return-today.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { goesToToday, type Return } from "./return-today.ts";

const MIN = 60_000;
const at = Date.UTC(2026, 11, 26, 15, 0);
const back = (over: Partial<Return> = {}): Return => ({
  installed: true, path: "/actions", left: { at, day: "2026-12-26" }, now: at + 10 * MIN, day: "2026-12-26", linkedAt: 0, unfinished: false, ...over,
});

test("the installed app opens on Today after five minutes away, or on a new day", () => {
  assert.equal(goesToToday(back()), true);
  assert.equal(goesToToday(back({ now: at + 5 * MIN })), true);
  assert.equal(goesToToday(back({ now: at + 4 * MIN })), false);
  assert.equal(goesToToday(back({ now: at + 1 * MIN, day: "2026-12-27" })), true);
});

test("ordinary browser tabs, and Today itself, are left alone", () => {
  assert.equal(goesToToday(back({ installed: false })), false);
  assert.equal(goesToToday(back({ path: "/helm" })), false);
  assert.equal(goesToToday(back({ left: null })), false);
});

test("a notification or widget opened since he left keeps its page; an older one doesn't", () => {
  assert.equal(goesToToday(back({ linkedAt: at + 10 * MIN })), false);
  assert.equal(goesToToday(back({ linkedAt: at - MIN })), true);
});

test("nothing half typed is ever left behind, even on a new day", () => {
  assert.equal(goesToToday(back({ unfinished: true })), false);
  assert.equal(goesToToday(back({ unfinished: true, day: "2026-12-27" })), false);
});
