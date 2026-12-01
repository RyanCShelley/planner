// Run with: node --experimental-strip-types --test lib/day-swipe.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { initialWheel, touchStep, wheelStep, type WheelInput, type WheelState } from "./day-swipe.ts";

/** Feeds wheel events 16ms apart (one frame) unless `at` is given, and returns the steps taken. */
function run(events: Partial<WheelInput>[], start = 1000) {
  let state: WheelState = initialWheel;
  let at = start;
  const steps: number[] = [];
  const horizontals: boolean[] = [];
  for (const e of events) {
    at = e.at ?? at + 16;
    const r = wheelStep(state, { deltaX: 0, deltaY: 0, shiftKey: false, ...e, at });
    state = r.state;
    if (r.step) steps.push(r.step);
    horizontals.push(r.horizontal);
  }
  return { steps, horizontals };
}

test("a trackpad swipe left (deltaX > 0) steps one day forward, momentum tail included", () => {
  const swipe = [8, 14, 22, 30, 26, 18, 12, 8, 5, 3, 2, 1, 1].map((deltaX) => ({ deltaX }));
  assert.deepEqual(run(swipe).steps, [1]);
});

test("a swipe right steps one day back", () => {
  assert.deepEqual(run([-10, -20, -30, -10, -4, -1].map((deltaX) => ({ deltaX }))).steps, [-1]);
});

test("two swipes separated by a pause step twice", () => {
  const one = [20, 30, 10, 2];
  const events = [...one.map((deltaX) => ({ deltaX })), { deltaX: 20, at: 2000 }, ...[30, 10, 2].map((deltaX) => ({ deltaX }))];
  assert.deepEqual(run(events).steps, [1, 1]);
});

test("a fresh swipe during the momentum tail counts as a new gesture", () => {
  const events = [20, 30, 15, 6, 3, 2, 25, 30].map((deltaX) => ({ deltaX }));
  assert.deepEqual(run(events).steps, [1, 1]);
});

test("vertical scrolling is left alone, even with a little sideways drift", () => {
  const { steps, horizontals } = run([{ deltaY: 40, deltaX: 5 }, { deltaY: 60, deltaX: -8 }, { deltaY: 30, deltaX: 3 }]);
  assert.deepEqual(steps, []);
  assert.deepEqual(horizontals, [false, false, false]);
});

test("a tiny sideways nudge does not step", () => {
  assert.deepEqual(run([{ deltaX: 6 }, { deltaX: 8 }, { deltaX: 4 }]).steps, []);
});

test("shift + mouse wheel steps (browsers that do not swap the deltas)", () => {
  assert.deepEqual(run([{ deltaY: 100, shiftKey: true }]).steps, [1]);
  assert.deepEqual(run([{ deltaY: -100, shiftKey: true }]).steps, [-1]);
});

test("touch: finger left = next day, right = previous, mostly-vertical or short = nothing", () => {
  assert.equal(touchStep(-80, 10), 1);
  assert.equal(touchStep(90, -12), -1);
  assert.equal(touchStep(-30, 0), 0);
  assert.equal(touchStep(-80, 70), 0);
});
