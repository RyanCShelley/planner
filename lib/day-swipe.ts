/**
 * Sideways gestures on the 1/3/5-day calendar step it a day, like the ‹ › arrows.
 * Pure decision logic (unit-tested in day-swipe.test.ts); the hook in use-day-swipe.ts wires it to the DOM.
 *
 * Trackpad (Mac): a two-finger sideways swipe arrives as a burst of wheel events with deltaX, then a
 * momentum tail. One gesture moves one day: once it steps, the rest of the burst is swallowed until the
 * wheel goes quiet or a fresh swipe starts. Shift + mouse wheel counts as sideways. Mostly-vertical
 * wheel events are left alone so the hours still scroll.
 */

/** Sideways travel (px) a gesture needs before it steps a day. */
export const WHEEL_THRESHOLD = 40;
/** A pause this long (ms) between wheel events ends a gesture. */
export const GESTURE_GAP_MS = 180;
/** Finger travel (px) a touch swipe needs. */
export const TOUCH_THRESHOLD = 50;

export type WheelState = { acc: number; stepped: boolean; lastAt: number; lastAbs: number };
export const initialWheel: WheelState = { acc: 0, stepped: false, lastAt: -Infinity, lastAbs: 0 };

export type WheelInput = { deltaX: number; deltaY: number; shiftKey: boolean; at: number };

/**
 * `horizontal`: the event is sideways and belongs to the calendar (the caller should preventDefault so
 * the browser does not swipe back a page). `step`: -1 previous day, 1 next day, 0 nothing yet.
 */
export function wheelStep(state: WheelState, e: WheelInput): { state: WheelState; step: -1 | 0 | 1; horizontal: boolean } {
  // Shift turns a plain mouse wheel sideways (most browsers already swap the deltas; some do not).
  const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
  const dy = e.shiftKey ? 0 : e.deltaY;
  if (Math.abs(dx) <= Math.abs(dy) || dx === 0) return { state, step: 0, horizontal: false };

  const abs = Math.abs(dx);
  const quiet = e.at - state.lastAt > GESTURE_GAP_MS;
  // A new swipe during the previous one's momentum tail: the deltas had died down and jump back up.
  const fresh = state.stepped && state.lastAbs < 6 && abs > 14 && abs > state.lastAbs * 3;
  let next: WheelState = quiet || fresh ? { acc: 0, stepped: false, lastAt: e.at, lastAbs: abs } : { ...state, lastAt: e.at, lastAbs: abs };

  if (next.stepped) return { state: next, step: 0, horizontal: true };
  // Direction change mid-gesture starts the count again.
  const acc = Math.sign(next.acc) === Math.sign(dx) || next.acc === 0 ? next.acc + dx : dx;
  if (Math.abs(acc) >= WHEEL_THRESHOLD) {
    next = { ...next, acc: 0, stepped: true };
    return { state: next, step: acc > 0 ? 1 : -1, horizontal: true };
  }
  return { state: { ...next, acc }, step: 0, horizontal: true };
}

/** Touch: a mostly-sideways swipe. Finger moving left shows the next day, like turning a page. */
export function touchStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < TOUCH_THRESHOLD || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}
