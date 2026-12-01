// Run with: node --experimental-strip-types --test lib/day-swipe.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { initialWheel, touchStep, wheelStep, type WheelInput, type WheelState } from "./day-swipe.ts";

const COL = 180; // a day column in the 3-day Mac view

/** Feeds wheel events 16ms apart (one frame) unless `at` is given, and returns the total days moved. */
function run(events: Partial<WheelInput>[], dayPx = COL, start = 1000) {
  let state: WheelState = initialWheel;
  let at = start;
  let days = 0;
  const horizontals: boolean[] = [];
  for (const e of events) {
    at = e.at ?? at + 16;
    const r = wheelStep(state, { deltaX: 0, deltaY: 0, shiftKey: false, ...e, at }, dayPx);
    state = r.state;
    days += r.step;
    horizontals.push(r.horizontal);
  }
  return { days, horizontals };
}
const burst = (deltas: number[]) => deltas.map((deltaX) => ({ deltaX }));

test("a short trackpad swipe left (deltaX > 0) moves one day forward", () => {
  assert.equal(run(burst([8, 16, 24, 30, 22, 12, 6, 3, 1])).days, 1); // ~122px, about two-thirds of a column
});

test("a short swipe right moves one day back", () => {
  assert.equal(run(burst([-10, -20, -30, -10, -4, -1])).days, -1);
});

test("a long swipe, momentum included, moves several days, about one per column of travel", () => {
  const flick = burst([20, 40, 60, 70, 70, 60, 50, 40, 30, 22, 16, 12, 8, 5, 3, 2, 1]); // ~509px
  assert.equal(run(flick).days, 3);
  // The same travel in the 1-day view (a wide column) is one day.
  assert.equal(run(flick, 600).days, 1);
});

test("leftover travel does not carry into the next swipe after a pause", () => {
  const events = [...burst([30, 30, 20]), { deltaX: 30, at: 2000 }, ...burst([30, 20])];
  assert.equal(run(events).days, 2);
});

test("vertical scrolling is left alone, even with a little sideways drift", () => {
  const { days, horizontals } = run([{ deltaY: 40, deltaX: 5 }, { deltaY: 60, deltaX: -8 }, { deltaY: 30, deltaX: 3 }]);
  assert.equal(days, 0);
  assert.deepEqual(horizontals, [false, false, false]);
});

test("a tiny sideways nudge does not step", () => {
  assert.equal(run(burst([6, 8, 4])).days, 0);
});

test("shift + mouse wheel steps a day per notch (browsers that do not swap the deltas)", () => {
  assert.equal(run([{ deltaY: 100, shiftKey: true }]).days, 1);
  assert.equal(run([{ deltaY: -100, shiftKey: true }]).days, -1);
});

test("touch: finger left = later, right = earlier; long swipes move more; short or vertical = nothing", () => {
  assert.equal(touchStep(-80, 10, 360), 1);
  assert.equal(touchStep(90, -12, 360), -1);
  assert.equal(touchStep(-400, 10, 180, 800), 2); // a slow, long drag
  assert.equal(touchStep(-30, 0, 360), 0);
  assert.equal(touchStep(-80, 70, 360), 0);
  // A fast flick (300px in 150ms = 2px/ms) carries on two extra days; a slow drag does not.
  assert.equal(touchStep(-300, 0, 360, 150), 3);
  assert.equal(touchStep(-300, 0, 360, 600), 1);
});
