import { test } from "node:test";
import assert from "node:assert/strict";
import { hideFor, visibleEvents } from "./calendar-visibility.ts";

const deep = { id: "me@x.com:abc_20261201", calendar_id: "me@x.com", series_id: "me@x.com:abc" };
const beth = { id: "team@x.com:ooo1", calendar_id: "team@x.com", series_id: null };
const lunch = { id: "me@x.com:lunch1", calendar_id: "me@x.com", series_id: null };

test("a taken-over event is never drawn, even with Show hidden on", () => {
  const r = visibleEvents([deep, lunch], [], new Set([deep.id]), true);
  assert.deepEqual(r.events.map((e) => e.id), [lunch.id]);
  assert.equal(r.hiddenCount, 0);
});

test("hiding one occurrence, a series, or a calendar", () => {
  assert.equal(hideFor(lunch, [{ scope: "event", key: lunch.id }])?.scope, "event");
  assert.equal(hideFor(deep, [{ scope: "series", key: "me@x.com:abc" }])?.scope, "series");
  assert.equal(hideFor(beth, [{ scope: "calendar", key: "team@x.com" }])?.scope, "calendar");
  assert.equal(hideFor(lunch, [{ scope: "series", key: "me@x.com:abc" }]), null);
});

test("the most specific rule wins (so Unhide removes the right one)", () => {
  const hides = [{ scope: "calendar" as const, key: "me@x.com" }, { scope: "event" as const, key: deep.id }];
  assert.equal(hideFor(deep, hides)?.scope, "event");
});

test("hidden events are counted, and drawn marked only when Show hidden is on", () => {
  const hides = [{ scope: "calendar" as const, key: "team@x.com" }];
  const off = visibleEvents([beth, lunch], hides, new Set(), false);
  assert.deepEqual(off.events.map((e) => e.id), [lunch.id]);
  assert.equal(off.hiddenCount, 1);
  const on = visibleEvents([beth, lunch], hides, new Set(), true);
  assert.equal(on.events.find((e) => e.id === beth.id)?.hidden, true);
  assert.equal(on.events.find((e) => e.id === lunch.id)?.hidden, undefined);
});
