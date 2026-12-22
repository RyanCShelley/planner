// Celebrations: pure rules with no imports, so they run under `node --test` as well as in the app.
//
// Ryan, 2026-12-06: celebrate more, in proportion to the win; rewards feed the six human needs
// (Robbins: certainty, variety, significance, connection, growth, contribution), and Helm nudges
// toward the need he has fed least.

export type Need = "certainty" | "variety" | "significance" | "connection" | "growth" | "contribution";
export type Size = "S" | "M" | "L";
export type WinKind = "three" | "streak" | "milestone" | "project" | "goal" | "daily";

export const NEEDS: { key: Need; label: string; color: string }[] = [
  { key: "certainty", label: "Certainty", color: "#2474C6" },
  { key: "variety", label: "Variety", color: "#D9711C" },
  { key: "significance", label: "Significance", color: "#C99700" },
  { key: "connection", label: "Connection", color: "#D2477A" },
  { key: "growth", label: "Growth", color: "#009E91" },
  { key: "contribution", label: "Contribution", color: "#8063BC" },
];
export const needInfo = (n: Need) => NEEDS.find((x) => x.key === n)!;

/** Streak lengths that earn a celebration (days, or weeks for "times a week" disciplines). */
export const STREAK_MARKS = [7, 30, 100] as const;

/** The menu size a win offers. Today's top 3 gets the animation only. */
export function sizeFor(kind: WinKind): Size | null {
  switch (kind) {
    case "three": return null;
    case "daily":
    case "streak": return "S";
    case "milestone": return "M";
    case "project":
    case "goal": return "L";
  }
}

/** The streak mark just reached, if the current streak sits exactly on one. */
export const streakMark = (current: number): number | null =>
  (STREAK_MARKS as readonly number[]).includes(current) ? current : null;

/** A streak win's key: the same streak hitting the same mark on the same last-done day is one win. */
export const streakKey = (disciplineId: string, mark: number, lastDone: string) => `${disciplineId}:${mark}:${lastDone}`;

export type PastWin = { need: Need | null; celebrated_at: string | null };

/** Days since each need was last fed by a picked celebration (null = never). */
export function needAges(wins: readonly PastWin[], now: Date): Record<Need, number | null> {
  const last = new Map<Need, number>();
  for (const w of wins) {
    if (!w.need || !w.celebrated_at) continue;
    const t = Date.parse(w.celebrated_at);
    if (!last.has(w.need) || t > last.get(w.need)!) last.set(w.need, t);
  }
  const out = {} as Record<Need, number | null>;
  for (const { key } of NEEDS) {
    const t = last.get(key);
    out[key] = t === undefined ? null : Math.floor((now.getTime() - t) / 86_400_000);
  }
  return out;
}

/** The need fed least recently (never fed first, in NEEDS order). */
export function staleNeed(ages: Record<Need, number | null>): { need: Need; days: number | null } {
  let best: { need: Need; days: number | null } | null = null;
  for (const { key } of NEEDS) {
    const d = ages[key];
    if (!best) best = { need: key, days: d };
    else if (best.days !== null && (d === null || d > best.days)) best = { need: key, days: d };
  }
  return best!;
}

/** One line for the nudge, or null when every need was fed in the last two weeks. */
export function nudgeLine(ages: Record<Need, number | null>): { need: Need; text: string } | null {
  const { need, days } = staleNeed(ages);
  if (days !== null && days < 14) return null;
  const label = needInfo(need).label;
  if (days === null) return { need, text: `${label} hasn't had a celebration yet.` };
  const weeks = Math.floor(days / 7);
  return { need, text: `Nothing has fed ${label} in ${weeks} weeks.` };
}

export type MenuItem = { id: string; title: string; need: Need; size: Size; sort: number };

/**
 * What the pick card offers first: items of the win's size, then the rest; within that, the
 * least-recently-fed need first. Ties keep the menu's own order.
 */
export function rankMenu<T extends MenuItem>(items: readonly T[], size: Size | null, ages: Record<Need, number | null>): T[] {
  const age = (n: Need) => (ages[n] === null ? Infinity : ages[n]!);
  const needOrder = (n: Need) => NEEDS.findIndex((x) => x.key === n);
  return [...items].sort((a, b) =>
    Number(b.size === size) - Number(a.size === size)
    || age(b.need) - age(a.need)
    || needOrder(a.need) - needOrder(b.need)
    || a.sort - b.sort);
}

/** Whole days from one local date (YYYY-MM-DD) to another, at least 1. */
export function daysBetween(from: string, to: string) {
  const p = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.max(1, Math.round((p(to) - p(from)) / 86_400_000) + 1);
}

/** Celebrations picked per need in the last `days` days (the Weekly Review's needs bars). */
export function needCounts(wins: readonly PastWin[], now: Date, days = 28): Record<Need, number> {
  const from = now.getTime() - days * 86_400_000;
  const out = Object.fromEntries(NEEDS.map((n) => [n.key, 0])) as Record<Need, number>;
  for (const w of wins) {
    if (w.need && w.celebrated_at && Date.parse(w.celebrated_at) >= from) out[w.need] += 1;
  }
  return out;
}

/** Needs quiet for two weeks or more (or never fed), quietest first. */
export function staleNeeds(ages: Record<Need, number | null>): { need: Need; days: number | null }[] {
  const age = (d: number | null) => (d === null ? Infinity : d);
  return NEEDS.map((n) => ({ need: n.key, days: ages[n.key] }))
    .filter((n) => n.days === null || n.days >= 14)
    .sort((a, b) => age(b.days) - age(a.days));
}

/** The review's nudge: the two quietest needs in one sentence, e.g. "No Connection in 3 weeks and no Contribution in 5." */
export function reviewNudge(ages: Record<Need, number | null>): { need: Need; text: string } | null {
  const stale = staleNeeds(ages).slice(0, 2);
  if (!stale.length) return null;
  const part = ({ need, days }: { need: Need; days: number | null }, i: number) => {
    const label = needInfo(need).label;
    if (days === null) return `no ${label} yet`;
    const weeks = Math.floor(days / 7);
    return i === 0 ? `no ${label} in ${weeks} ${weeks === 1 ? "week" : "weeks"}` : `no ${label} in ${weeks}`;
  };
  const text = stale.map(part).join(" and ");
  return { need: stale[0].need, text: `${text[0].toUpperCase()}${text.slice(1)}.` };
}
