// Run with: node --experimental-strip-types --test lib/sequence.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { orderPlan } from "./sequence.ts";
import type { Item } from "./types.ts";

let n = 0;
const item = (title: string, chunk: string | null, extra: Partial<Item> = {}) =>
  ({ id: title, title, chunk, created_at: `2026-12-15T10:00:${String(n++).padStart(2, "0")}Z`, done_at: null, maybe: false, seq: null, waits_on: null, ...extra }) as Item;

test("parts with no actions yet still show, in the approved order", () => {
  const plan = orderPlan([item("Pull it out", "Clear it")], [{ name: "Lay out", why: "" }, { name: "Clear it", why: "" }]);
  assert.deepEqual(plan.chunks.map((c) => c.name), ["Lay out", "Clear it"]);
  assert.equal(plan.chunks[0].items.length, 0);
  assert.equal(plan.chunks[0].done, false, "an empty part is never done");
});

test("chunks not in the saved order come after it, then Other", () => {
  const plan = orderPlan([item("a", null), item("b", "New one"), item("c", "Saved")], [{ name: "Saved" }]);
  assert.deepEqual(plan.chunks.map((c) => c.name), ["Saved", "New one", ""]);
});

test("the next action skips a part that waits on an unfinished part", () => {
  const items = [item("wire", "Power"), item("clear", "Clear it")];
  const order = [{ name: "Power", waits_on: ["Clear it"] }, { name: "Clear it" }];
  const plan = orderPlan(items, order);
  assert.equal(plan.upNext, "clear");
  assert.ok(plan.blocked.has("Power"));
});

test("a part's wait ends when the part it waits on is done", () => {
  const items = [item("clear", "Clear it", { done_at: "2026-12-15T11:00:00Z" }), item("wire", "Power")];
  const plan = orderPlan(items, [{ name: "Clear it" }, { name: "Power", waits_on: ["Clear it"] }]);
  assert.equal(plan.upNext, "wire");
  assert.equal(plan.blocked.size, 0);
});

test("done_when and waits_on come through on each part", () => {
  const plan = orderPlan([], [{ name: "A", done_when: "floor empty" }, { name: "B", waits_on: ["A", "B"] }]);
  assert.equal(plan.chunks[0].done_when, "floor empty");
  assert.deepEqual(plan.chunks[1].waits_on, ["A"], "a part never waits on itself");
});
