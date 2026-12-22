// Run with: node --experimental-strip-types --test lib/deck.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLifePlanCards, buildStack, dayShuffle, deckStreak, financialCardsFor, resolutionsFor, valueOfDay } from "./deck.ts";
import type { DeckCard, LifeValue } from "./types.ts";

const card = (id: string, kind: DeckCard["kind"], sort: number, last_shown: string | null = null) =>
  ({ id, kind, title: id, body: id, sort, saved_at: null, last_shown }) as DeckCard;
const values = ["Faithfulness", "Kindness", "Mercy", "Truthfulness", "Discipline", "Joy"]
  .map((name, n) => ({ id: name, name, looks_like: "", sort: n + 1 })) as LifeValue[];

test("the value of the day rotates, unless one was chosen", () => {
  assert.notEqual(valueOfDay(values, "2026-12-15")!.id, valueOfDay(values, "2026-12-16")!.id);
  assert.equal(valueOfDay(values, "2026-12-15", "Joy")!.id, "Joy");
  assert.equal(valueOfDay([], "2026-12-15"), undefined);
});

test("three resolutions a day: never shown first, then shown longest ago; stable once shown today", () => {
  const res = [card("a", "resolution", 1, "2026-12-14"), card("b", "resolution", 2, null), card("c", "resolution", 3, "2026-12-10"),
    card("d", "resolution", 4, "2026-12-12"), card("e", "resolution", 5, "2026-12-13")];
  assert.deepEqual(resolutionsFor(res, "2026-12-15").map((c) => c.id), ["b", "c", "d"]);
  const shown = res.map((c) => (["a", "e"].includes(c.id) ? { ...c, last_shown: "2026-12-15" } : c));
  assert.deepEqual(resolutionsFor(shown, "2026-12-15").map((c) => c.id), ["a", "e"]);
});

test("the stack: mission first, finish last, a short rotating middle", () => {
  const cards = [card("m", "mission", 1), card("f", "financial", 1), ...[1, 2, 3, 4, 5].map((n) => card(`r${n}`, "resolution", n))];
  const stack = buildStack({ cards, values, core: [{ id: "a", name: "Faith", icon: "x", line: "Devotional" }], day: "2026-12-15" });
  assert.equal(stack.length, 8); // mission, value, 3 resolutions, financial, core four, finish
  assert.deepEqual(stack[0], { kind: "card", card: cards[0] });
  assert.equal(stack.at(-1)!.kind, "finish");
  assert.equal(stack.filter((s) => s.kind === "card" && s.card.kind === "resolution").length, 3);
});

test("an empty deck is just the finish card", () => {
  assert.deepEqual(buildStack({ cards: [], values: [], core: [], day: "2026-12-15" }), [{ kind: "finish" }]);
});

test("the shuffle is the same all day and keeps every item", () => {
  const list = [1, 2, 3, 4, 5, 6];
  assert.deepEqual(dayShuffle(list, "2026-12-15"), dayShuffle(list, "2026-12-15"));
  assert.deepEqual([...dayShuffle(list, "2026-12-15")].sort(), list);
});

test("streak counts days in a row; today unread doesn't break it", () => {
  const c = (day: string) => ({ day, deck_read_at: `${day}T12:00:00Z` });
  const rows = [c("2026-12-10"), c("2026-12-11"), c("2026-12-12"), c("2026-12-13"), c("2026-12-14"), c("2026-12-01"), { day: "2026-12-15", deck_read_at: null }];
  assert.deepEqual(deckStreak(rows, "2026-12-15"), { current: 5, best: 5 });
  assert.deepEqual(deckStreak([...rows, c("2026-12-15")], "2026-12-15"), { current: 6, best: 6 });
  assert.deepEqual(deckStreak([c("2026-12-12")], "2026-12-15"), { current: 0, best: 1 });
});

test("buildLifePlanCards returns Purpose, Value, and 3 Resolutions (excluding financial)", () => {
  const cards = [
    card("m", "mission", 1),
    card("f1", "financial", 1),
    card("f2", "financial", 2),
    ...[1, 2, 3, 4].map((n) => card(`r${n}`, "resolution", n)),
  ];
  const out = buildLifePlanCards({ cards, values, chosenValueId: "Joy", day: "2026-12-22" });
  assert.equal(out.length, 5);
  assert.equal(out[0].kind, "mission");
  assert.equal(out[1].kind, "value");
  assert.equal(out[1].kind === "value" ? out[1].value.name : "", "Joy");
  assert.deepEqual(
    out.slice(2).map((c) => c.label),
    ["Resolution 01", "Resolution 02", "Resolution 03"],
  );
  assert.deepEqual(financialCardsFor(cards).map((c) => c.id), ["f1", "f2"]);
});
