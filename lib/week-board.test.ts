// Run with: node --experimental-strip-types --test lib/week-board.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { meetingCue, meetingsByDay } from "./week-board.ts";

test("counts real meetings once per day", () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
  const m = meetingsByDay([
    { title: "Client call", start: at(14, 9), meeting: true },
    { title: "Client call", start: at(14, 9), meeting: true }, // same meeting on a second calendar
    { title: "Focus block", start: at(14, 10), meeting: false },
    { title: "Offsite", start: at(14, 0), meeting: true, all_day: true },
    { title: "1:1", start: at(15, 14), meeting: true },
  ]);
  assert.equal(m.get("2026-12-14"), 1);
  assert.equal(m.get("2026-12-15"), 1);
});

test("cue says how full the day is", () => {
  assert.deepEqual(meetingCue(0), { text: "No meetings · open", tone: "open" });
  assert.equal(meetingCue(1).text, "1 meeting · open");
  assert.equal(meetingCue(3).tone, "some");
  assert.deepEqual(meetingCue(7), { text: "7 meetings · busy", tone: "busy" });
});
