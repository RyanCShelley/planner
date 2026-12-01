// Dragging an event or slot on the 24-hour grid: move it (keeps its length) or pull its bottom edge (changes
// its length). Everything snaps to 15 minutes and stays inside the day.

export const SNAP_MIN = 15;
export const MIN_LEN = 15;
const DAY_MIN = 24 * 60;

const snap = (min: number) => Math.round(min / SNAP_MIN) * SNAP_MIN;

export type DragKind = "move" | "resize";

/**
 * Where the item lands after the pointer moved `dyPx` down (negative = up), with `hourPx` pixels per hour.
 * Returns whole minutes from midnight.
 */
export function dragTimes(kind: DragKind, startMin: number, endMin: number, dyPx: number, hourPx: number) {
  const delta = snap((dyPx / hourPx) * 60);
  const len = endMin - startMin;
  if (kind === "resize") {
    const end = Math.min(DAY_MIN, Math.max(startMin + MIN_LEN, snap(endMin + delta)));
    return { startMin, endMin: end };
  }
  const start = Math.min(DAY_MIN - len, Math.max(0, snap(startMin + delta)));
  return { startMin: start, endMin: start + len };
}

/** True once the pointer has moved far enough to count as a drag rather than a click. */
export const isDrag = (dx: number, dy: number) => Math.hypot(dx, dy) >= 4;
