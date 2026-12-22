// Dates are plain YYYY-MM-DD in Ryan's local day.
export const toISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const today = () => toISO(new Date());

export function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return toISO(new Date(y, m - 1, d + n));
}

export function dayLabel(iso: string) {
  const t = today();
  if (iso === t) return "Today";
  if (iso === addDays(t, 1)) return "Tomorrow";
  if (iso === addDays(t, -1)) return "Yesterday";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** Always returns next week's Monday (weeks start on Monday). */
export function nextMonday(from = today()) {
  const [y, m, d] = from.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const daysUntilNextMon = dow === 0 ? 1 : 8 - dow;
  return toISO(new Date(y, m - 1, d + daysUntilNextMon));
}

/** This week's Monday (weeks start on Monday). */
export function weekStart(from = today()) {
  return addDays(nextMonday(from), -7);
}

export function firstOfNextMonth(from = today()) {
  const [y, m] = from.split("-").map(Number);
  return toISO(new Date(y, m, 1));
}
