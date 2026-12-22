// "Am I moving toward it or away from it?" for the core four and for roles (Overwell-style), from what Helm already
// logs: tasks finished, discipline days kept and, for areas, the nightly core four check in End the day.
// Each thing gets a 0-100 score for the last 4 weeks and for the 4 weeks before; the change is the arrow.

export const WINDOW = 28;

/** What happened for one area or role in one 4-week window. */
export type Signals = {
  /** Tasks finished. */
  done: number;
  /** Discipline days (or weeks) kept, and how many were asked for. Omitted when it has no disciplines. */
  kept?: [number, number];
  /** Nightly core four check ratings: 1..3 (legacy) or 1..5 (Daily review). Areas only. */
  ratings?: number[];
  /** Scale for `ratings` (defaults to 3 when all values <= 3, or 5 if any value > 3). */
  ratingScale?: 3 | 5;
};

/** 0-100. Tasks saturate (8 in 4 weeks is about two thirds), and only the parts with data count. */
export function score(s: Signals) {
  const parts = [1 - Math.exp(-s.done / 8)];
  if (s.kept && s.kept[1] > 0) parts.push(Math.min(1, s.kept[0] / s.kept[1]));
  if (s.ratings?.length) {
    const scale = s.ratingScale ?? (s.ratings.some((r) => r > 3) ? 5 : 3);
    const denom = scale === 5 ? 4 : 2;
    const avg = s.ratings.reduce((a, b) => a + b, 0) / s.ratings.length;
    parts.push(Math.max(0, Math.min(1, (avg - 1) / denom)));
  }
  return Math.round((100 * parts.reduce((a, b) => a + b, 0)) / parts.length);
}

export type Direction = "toward" | "away" | "steady";
export type Move = { id: string; name: string; now: number; before: number; delta: number; dir: Direction };

/** A change of 3 points or more either way is a direction; less is steady. */
export const STEADY = 3;

export function moves(rows: { id: string; name: string; now: Signals; before: Signals }[]): Move[] {
  return rows.map(({ id, name, now, before }) => {
    const a = score(now), b = score(before), delta = a - b;
    return { id, name, now: a, before: b, delta, dir: delta >= STEADY ? "toward" : delta <= -STEADY ? "away" : "steady" };
  });
}

/** Biggest shift (largest rise, or largest change when nothing rose), slowest to move, and anything moving away. */
export function headline(list: Move[]) {
  if (!list.length) return { biggest: null, slowest: null, away: [] as Move[] };
  const rising = list.filter((m) => m.delta > 0);
  const biggest = (rising.length ? rising : list).reduce((x, y) => (Math.abs(y.delta) > Math.abs(x.delta) ? y : x));
  const others = list.filter((m) => m !== biggest);
  const slowest = others.length ? others.reduce((x, y) => (Math.abs(y.delta) < Math.abs(x.delta) ? y : x)) : null;
  const away = list.filter((m) => m.dir === "away" && m !== biggest).sort((x, y) => x.delta - y.delta);
  return { biggest, slowest: slowest && slowest.dir === "away" ? null : slowest, away };
}

const shift = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

/** The two windows, as inclusive local days: the last 28 days through today, and the 28 before. */
export function windows(today: string) {
  return { now: [shift(today, -(WINDOW - 1)), today] as const, before: [shift(today, -(2 * WINDOW - 1)), shift(today, -WINDOW)] as const };
}

/** Whole days from one local day to another. */
export const daysBetween = (from: string, to: string) => {
  const [a, b] = [from, to].map((s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); });
  return Math.round((b - a) / 86_400_000);
};

/** A role nothing was done for in 14 days or more is "quiet". */
export const QUIET = 14;

/** Points on a smooth closed curve through radar points (Catmull-Rom as cubic Béziers): an SVG path. */
export function smoothPath(points: [number, number][]) {
  const n = points.length;
  if (n < 3) return "";
  const k = 1 / 4.5;
  const f = (v: number) => v.toFixed(1);
  let d = `M${f(points[0][0])},${f(points[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
    d += ` C${f(p1[0] + (p2[0] - p0[0]) * k)},${f(p1[1] + (p2[1] - p0[1]) * k)} ${f(p2[0] - (p3[0] - p1[0]) * k)},${f(p2[1] - (p3[1] - p1[1]) * k)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d + "Z";
}
