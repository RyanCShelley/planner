// Mac list/calendar split (Inbox, Today): how wide the list is, and whether it is tucked away.
// Pure so it can be unit-tested; components/list-pane.tsx does the DOM work.

export type PaneState = { width: number; collapsed: boolean };

export const DEFAULT_WIDTH = 520;
/** Narrowest the list can be while open: rows still fit a title plus tags. */
export const MIN_LIST = 340;
/** The calendar always keeps at least this much room. */
export const MIN_CALENDAR = 480;
/** Dragging the divider left of this tucks the list away (like Akiflow). */
export const SNAP_COLLAPSE = 200;
export const KEY_STEP = 32;
export const STORAGE_KEY = "helm:list-pane";

export const DEFAULT_PANE: PaneState = { width: DEFAULT_WIDTH, collapsed: false };

/** The list width that fits a split `container` px wide (0 = not measured yet: trust the stored width). */
export function fitWidth(width: number, container: number) {
  const max = container > 0 ? Math.max(MIN_LIST, container - MIN_CALENDAR) : Infinity;
  return Math.round(Math.min(max, Math.max(MIN_LIST, width)));
}

/** Where a divider drag at `x` px from the split's left edge leaves the list. */
export function dragTo(x: number, container: number, prev: PaneState): PaneState {
  if (x < SNAP_COLLAPSE) return { width: prev.width, collapsed: true };
  return { width: fitWidth(x, container), collapsed: false };
}

/** Arrow keys on the divider: nudge the width; left from the minimum tucks the list, right reopens it. */
export function nudge(prev: PaneState, dir: -1 | 1, container: number): PaneState {
  if (prev.collapsed) return dir === 1 ? { ...prev, collapsed: false } : prev;
  const width = fitWidth(prev.width, container);
  if (dir === -1 && width <= MIN_LIST) return { width, collapsed: true };
  return { width: fitWidth(width + dir * KEY_STEP, container), collapsed: false };
}

/** Reads what localStorage holds; anything odd falls back to the default. */
export function parsePane(raw: string | null): PaneState {
  if (!raw) return DEFAULT_PANE;
  try {
    const v = JSON.parse(raw) as Partial<PaneState>;
    const width = typeof v.width === "number" && Number.isFinite(v.width) ? Math.max(MIN_LIST, Math.round(v.width)) : DEFAULT_WIDTH;
    return { width, collapsed: v.collapsed === true };
  } catch {
    return DEFAULT_PANE;
  }
}
