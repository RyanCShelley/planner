// Run with: node --experimental-strip-types --test lib/calendar-hides.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { bareId, visibleEvents, type CalendarHide } from "./calendar-hides.ts";

const ev = (id: string, series_id: string | null = null, calendar_id = "me@x.com") => ({ id: `${calendar_id}:${id}`, series_id: series_id && `${calendar_id}:${series_id}`, calendar_id });
const hide = (scope: CalendarHide["scope"], key: string): CalendarHide => ({ id: key, scope, key, label: null });
const ids = (events: { id: string }[]) => events.map((e) => e.id);

test("hiding one event leaves the rest of its series", () => {
  const events = [ev("choir_1", "choir"), ev("choir_2", "choir"), ev("dentist")];
  assert.deepEqual(ids(visibleEvents(events, [hide("event", "me@x.com:choir_1")])), ["me@x.com:choir_2", "me@x.com:dentist"]);
});

test("hiding a series hides every occurrence, on every calendar it was copied to", () => {
  const events = [ev("choir_1", "choir"), ev("choir_9", "choir_R20270105T230000Z"), ev("choir_2", "choir", "family@x.com"), ev("dentist")];
  assert.deepEqual(ids(visibleEvents(events, [hide("series", "me@x.com:choir")])), ["me@x.com:dentist"]);
});

test("hiding a calendar hides only that calendar, and 'show' hides nothing", () => {
  const events = [ev("a"), ev("b", null, "team@x.com")];
  assert.deepEqual(ids(visibleEvents(events, [hide("calendar", "team@x.com")])), ["me@x.com:a"]);
  assert.equal(visibleEvents(events, [hide("show", "team@x.com")]).length, 2);
});

test("bareId keeps ids that only look like a split", () => {
  assert.equal(bareId("cal:abc_20270105T230000Z"), "abc_20270105T230000Z");
});
