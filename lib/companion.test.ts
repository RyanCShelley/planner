import test from "node:test";
import assert from "node:assert/strict";
import { COMPANIONS, companionOf, filterChannels, sortChannels } from "./companion.ts";

test("companionOf defaults legacy rows to navigator and preserves pilot", () => {
  assert.equal(companionOf({}), "navigator");
  assert.equal(companionOf({ companion: "navigator" }), "navigator");
  assert.equal(companionOf({ companion: "pilot" }), "pilot");
  assert.equal(COMPANIONS.pilot.name, "Pilot");
  assert.equal(COMPANIONS.navigator.name, "Navigator");
});

test("sortChannels puts pinned channels first, then newest updated_at", () => {
  const list = [
    { id: "1", title: "Older", updated_at: "2026-12-20T10:00:00Z", pinned: false },
    { id: "2", title: "Newest", updated_at: "2026-12-23T10:00:00Z", pinned: false },
    { id: "3", title: "Pinned old", updated_at: "2026-12-18T10:00:00Z", pinned: true },
    { id: "4", title: "Pinned new", updated_at: "2026-12-22T10:00:00Z", pinned: true },
  ];
  assert.deepEqual(
    sortChannels(list).map((c) => c.id),
    ["4", "3", "2", "1"],
  );
});

test("filterChannels filters by companion role and search query", () => {
  const list = [
    { id: "1", title: "Q1 Strategy", summary: "Focus on core outcomes", companion: "navigator" as const, updated_at: "2026-12-23T10:00:00Z" },
    { id: "2", title: "Daily Execution", summary: "Clear inbox", companion: "pilot" as const, updated_at: "2026-12-23T11:00:00Z" },
    { id: "3", title: "Legacy Topic", summary: "Strategy review", updated_at: "2026-12-22T09:00:00Z" },
  ];
  assert.deepEqual(filterChannels(list, "pilot", "").map((c) => c.id), ["2"]);
  assert.deepEqual(filterChannels(list, "navigator", "").map((c) => c.id), ["1", "3"]);
  assert.deepEqual(filterChannels(list, "all", "strategy").map((c) => c.id), ["1", "3"]);
  assert.deepEqual(filterChannels(list, "pilot", "strategy").map((c) => c.id), []);
});
