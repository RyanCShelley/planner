/**
 * Sideways gestures on the 1/3/5-day calendar step it by days, like the ‹ › arrows.
 * Pure decision logic (unit-tested in day-swipe.test.ts); DayCalendar wires it to the DOM.
 *
 * The days follow the fingers: a short swipe moves one day, and each further day column's width of
 * travel moves one more, so a long swipe (or a flick whose trackpad momentum keeps coasting) moves
 * several, one at a time as it goes. Shift + mouse wheel counts as sideways. Mostly-vertical wheel events are left alone so the
 * hours still scroll.
 */

/** A pause this long (ms) between wheel events ends a gesture; leftover travel is dropped. */
export const GESTURE_GAP_MS = 180;
/** Finger travel (px) a touch swipe needs before it moves at all. */
export const TOUCH_THRESHOLD = 50;

/** Travel (px) that moves the first day; each further day takes one column's width. */
export const FIRST_STEP_PX = 60;

export type WheelState = { travel: number; moved: number; lastAt: number };
export const initialWheel: WheelState = { travel: 0, moved: 0, lastAt: -Infinity };

export type WheelInput = { deltaX: number; deltaY: number; shiftKey: boolean; at: number };

/** Days a gesture of `travel` px has earned: the first at FIRST_STEP_PX, then one per column. */
const daysFor = (travel: number, unit: number) => {
  const first = Math.min(FIRST_STEP_PX, unit / 2);
  const abs = Math.abs(travel);
  return abs < first ? 0 : Math.sign(travel) * (1 + Math.floor((abs - first) / unit));
};

/**
 * `horizontal`: the event is sideways and belongs to the calendar (the caller should preventDefault so
 * the browser does not swipe back a page). `step`: days to move now, negative = back, 0 = nothing.
 * `dayPx`: the width of one day column.
 */
export function wheelStep(state: WheelState, e: WheelInput, dayPx: number): { state: WheelState; step: number; horizontal: boolean } {
  // Shift turns a plain mouse wheel sideways (most browsers already swap the deltas; some do not).
  const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
  const dy = e.shiftKey ? 0 : e.deltaY;
  if (Math.abs(dx) <= Math.abs(dy) || dx === 0) return { state, step: 0, horizontal: false };

  const quiet = e.at - state.lastAt > GESTURE_GAP_MS;
  // A pause, or a change of direction, starts a new gesture.
  const fresh = quiet || (state.travel !== 0 && Math.sign(state.travel) !== Math.sign(dx));
  const travel = (fresh ? 0 : state.travel) + dx;
  const moved = fresh ? 0 : state.moved;
  const earned = daysFor(travel, Math.max(40, dayPx));
  return { state: { travel, moved: earned, lastAt: e.at }, step: earned - moved, horizontal: true };
}

/**
 * Touch: a mostly-sideways swipe. Finger moving left shows later days, like turning a page. A longer
 * swipe moves more, and a fast flick carries on a little further (up to 3 extra days), like momentum.
 * `ms`: how long the finger was down.
 */
export function touchStep(dx: number, dy: number, dayPx: number, ms = 300): number {
  if (Math.abs(dx) < TOUCH_THRESHOLD || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  const speed = Math.abs(dx) / Math.max(1, ms); // px per ms
  const flick = Math.min(3, Math.floor(Math.max(0, speed - 0.6) / 0.6));
  const days = Math.max(1, Math.round(Math.abs(dx) / Math.max(40, dayPx))) + flick;
  return dx < 0 ? days : -days;
}
