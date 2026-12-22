import type { Item } from "./types";

/** "2.5h" */
export function fmtHours(min: number) {
  return `${Math.round((min / 60) * 10) / 10}h`;
}

/** "Tue, Dec 15" */
export function fmtFullDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** Total estimate of a list ("1h 30m"), 30 minutes for a task without one. */
export function fmtTotalMin(items: Item[]) {
  const mins = items.reduce((sum, i) => sum + (i.est_min ?? 30), 0);
  if (mins === 0) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

/** "Dec 10 to 16", or "Dec 28 to Jan 3" across a month. */
export function shortRange(fromIso: string, toIso: string) {
  const d = (iso: string) => { const [y, m, dd] = iso.split("-").map(Number); return new Date(y, m - 1, dd); };
  const a = d(fromIso), b = d(toIso);
  const month = (x: Date) => x.toLocaleDateString("en-US", { month: "short" });
  return `${month(a)} ${a.getDate()} to ${month(a) === month(b) ? "" : `${month(b)} `}${b.getDate()}`;
}
