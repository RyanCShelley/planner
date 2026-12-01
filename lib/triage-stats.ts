import type { TriageDecision, TriageFeedback } from "./types";

export type Acceptance = {
  n: number;
  /** Applied exactly as Helm guessed. */
  untouched: number;
  area: number;
  /** Tasks only: project or goal matched (both empty counts as a match). */
  target: number;
  /** Tasks only: duration matched. */
  duration: number;
};

const same = (a?: string | number | null, b?: string | number | null) =>
  (a ?? null) === (b ?? null) || (typeof a === "string" && typeof b === "string" && a.trim().toLowerCase() === b.trim().toLowerCase());

const pct = (hits: number, total: number) => (total ? Math.round((hits / total) * 100) : 0);

const isTask = (d: TriageDecision) => d.type !== "note";

/** How often Organize's guess survived, overall and per field. Percentages, 0 to 100. */
export function acceptance(rows: TriageFeedback[]): Acceptance {
  const tasks = rows.filter((r) => isTask(r.chosen) && isTask(r.suggested));
  return {
    n: rows.length,
    untouched: pct(rows.filter((r) => !r.edited).length, rows.length),
    area: pct(rows.filter((r) => same(r.suggested.area, r.chosen.area)).length, rows.length),
    target: pct(tasks.filter((r) => same(r.suggested.target, r.chosen.target)).length, tasks.length),
    duration: pct(tasks.filter((r) => same(r.suggested.est_min, r.chosen.est_min)).length, tasks.length),
  };
}

/** Decisions before and after the first approved rules, so the profile's effect is visible. */
export function beforeAfter(rows: TriageFeedback[], firstApprovedAt: string | null) {
  if (!firstApprovedAt) return { before: acceptance(rows), after: null };
  return {
    before: acceptance(rows.filter((r) => r.created_at < firstApprovedAt)),
    after: acceptance(rows.filter((r) => r.created_at >= firstApprovedAt)),
  };
}
