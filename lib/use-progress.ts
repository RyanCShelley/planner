"use client";

// Feeds lib/progress.ts from what Helm already stores: completions, discipline check-ins and the nightly core
// four check. Also the per-role numbers the Roles cards show (done this week, 4-week average, overdue, quiet days)
// and where each role's projects stand.
import { useMemo } from "react";
import { useAreaRoles, useAreas, useCheckins, useCompletionsSince, useGoals, useItems, useProjects } from "./data";
import { useDisciplineChecks, useDisciplines, ruleOf } from "./disciplines";
import { toISO, today as todayISO, weekStart } from "./dates";
import { daysBetween, moves, windows, type Move, type Signals } from "./progress";
import { orderPlan } from "./sequence";
import { isScheduled, mondayOf, shift } from "./streaks";
import type { Area, AreaRole, Discipline, Item, Project } from "./types";

type Span = readonly [string, string];
const within = (day: string, [from, to]: Span) => day >= from && day <= to;

/** Discipline days kept and asked for within a span (weeks for "times a week"); excused days and today-still-open don't count against. */
export function keptIn(d: Discipline, checks: ReadonlyMap<string, string>, span: Span, today: string): [number, number] {
  const rule = ruleOf(d);
  const from = span[0] > d.start_date ? span[0] : d.start_date;
  const to = span[1] < today ? span[1] : today;
  let kept = 0, due = 0;
  if (from > to) return [0, 0];
  if (d.cadence === "weekly") {
    const per = d.times_per_week ?? 1;
    for (let mon = mondayOf(from); mon <= to; mon = shift(mon, 7)) {
      let done = 0;
      for (let i = 0; i < 7; i++) { const day = shift(mon, i); if (day >= from && day <= to && checks.get(day) === "done") done++; }
      const got = Math.min(done, per);
      kept += got;
      due += shift(mon, 6) < today ? per : got;
    }
    return [kept, due];
  }
  for (let day = from; day <= to; day = shift(day, 1)) {
    if (!isScheduled(rule, day)) continue;
    const s = checks.get(day);
    if (s === "excused") continue;
    if (s === "done") { kept++; due++; } else if (day < today) due++;
  }
  return [kept, due];
}

export type ProjectStand = {
  project: Project;
  parts: number;
  partsDone: number;
  /** "Part 2 of 5 · Demo the kitchen" when broken down. */
  current: string | null;
  next: Item | null;
};

export function projectStand(project: Project, items: Item[]): ProjectStand {
  const plan = orderPlan(items, project.chunk_order ?? []);
  const parts = plan.chunks.filter((c) => c.name);
  const at = parts.findIndex((c) => !c.done);
  return {
    project,
    parts: parts.length,
    partsDone: parts.filter((c) => c.done).length,
    current: at >= 0 ? `Part ${at + 1} of ${parts.length} · ${parts[at].name}` : null,
    next: items.find((i) => i.id === plan.upNext) ?? null,
  };
}

export type RoleStats = {
  role: AreaRole;
  area: Area | undefined;
  move: Move;
  doneThisWeek: number;
  weeklyAvg: number;
  overdue: number;
  /** Days since something was last done for it, or null when nothing in 8 weeks. */
  sinceLast: number | null;
  /** Tasks done in each of the last 4 weeks (7-day spans ending today), oldest first. */
  weeks: number[];
  disciplines: { d: Discipline; kept: [number, number] }[];
  projects: ProjectStand[];
  open: Item[];
};

export function useProgress() {
  const today = todayISO();
  const span = useMemo(() => windows(today), [today]);
  const { areas } = useAreas();
  const { roles } = useAreaRoles();
  const { projects } = useProjects();
  const { goals } = useGoals();
  const { items } = useItems({ open: false });
  const completions = useCompletionsSince(span.before[0]);
  const { disciplines } = useDisciplines();
  const checks = useDisciplineChecks();
  const { checkins } = useCheckins(span.before[0]);
  const loading = completions === null;

  return useMemo(() => {
    const done = (completions ?? []).map((c) => ({ ...c, day: toISO(new Date(c.completed_at)) }));
    const core = areas.filter((a) => a.name !== "General").sort((a, b) => a.sort - b.sort).slice(0, 4);
    const sortedRoles = [...roles].sort((a, b) =>
      (areas.find((x) => x.id === a.area_id)?.sort ?? 99) - (areas.find((x) => x.id === b.area_id)?.sort ?? 99) || a.sort - b.sort);

    const signals = (match: (c: { area_id: string | null; role_id: string | null }) => boolean, ds: Discipline[], s: Span, areaId?: string): Signals => {
      const kept = ds.reduce<[number, number]>((acc, d) => {
        const [k, due] = keptIn(d, checks.get(d.id) ?? new Map(), s, today);
        return [acc[0] + k, acc[1] + due];
      }, [0, 0]);
      const windowCheckins = areaId ? checkins.filter((c) => within(c.day, s) && c.area_ratings?.[areaId]) : [];
      const ratings = areaId
        ? windowCheckins.map((c) => {
            const raw = c.area_ratings[areaId]!;
            // Normalize legacy 1-3 ratings onto 1-5 when mixing scales in the same window.
            return c.rating_scale === 5 || raw > 3 ? raw : raw === 1 ? 1 : raw === 2 ? 3 : 5;
          })
        : undefined;
      return {
        done: done.filter((c) => within(c.day, s) && match(c)).length,
        kept: ds.length ? kept : undefined,
        ratings,
        ratingScale: ratings?.length ? 5 : undefined,
      };
    };

    const areaMoves = moves(core.map((a) => {
      const ds = disciplines.filter((d) => d.area_id === a.id);
      const match = (c: { area_id: string | null }) => c.area_id === a.id;
      return { id: a.id, name: a.name, now: signals(match, ds, span.now, a.id), before: signals(match, ds, span.before, a.id) };
    }));
    const roleMoves = moves(sortedRoles.map((r) => {
      const ds = disciplines.filter((d) => d.role_id === r.id);
      const match = (c: { role_id: string | null }) => c.role_id === r.id;
      return { id: r.id, name: r.name, now: signals(match, ds, span.now), before: signals(match, ds, span.before) };
    }));

    // A project belongs to its goal's role, or else the role most of its tasks carry.
    const goalOf = new Map(goals.filter((g) => g.project_id).map((g) => [g.project_id!, g]));
    const projectItems = (p: Project) => items.filter((i) => i.project_id === p.id || (i.goal_id && i.goal_id === goalOf.get(p.id)?.id));
    const roleOfProject = new Map<string, string>();
    for (const p of projects.filter((x) => x.status !== "done")) {
      let rid = goalOf.get(p.id)?.role_id ?? null;
      if (!rid) {
        const tally = new Map<string, number>();
        for (const i of projectItems(p)) if (i.role_id) tally.set(i.role_id, (tally.get(i.role_id) ?? 0) + 1);
        rid = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      }
      if (rid) roleOfProject.set(p.id, rid);
    }

    const monday = weekStart(today);
    const roleStats: RoleStats[] = sortedRoles.map((role, idx) => {
      const mine = done.filter((c) => c.role_id === role.id);
      const last = mine.map((c) => c.day).sort().at(-1);
      return {
        role,
        area: areas.find((a) => a.id === role.area_id),
        move: roleMoves[idx],
        doneThisWeek: mine.filter((c) => c.day >= monday).length,
        weeklyAvg: Math.round((mine.filter((c) => within(c.day, span.now)).length / 4) * 10) / 10,
        overdue: items.filter((i) => i.role_id === role.id && !i.done_at && !i.someday && i.due_date && i.due_date < today).length,
        sinceLast: last ? daysBetween(last, today) : null,
        weeks: [3, 2, 1, 0].map((k) => mine.filter((c) => within(c.day, [shift(today, -7 * k - 6), shift(today, -7 * k)])).length),
        disciplines: disciplines.filter((d) => d.role_id === role.id).map((d) => ({ d, kept: keptIn(d, checks.get(d.id) ?? new Map(), span.now, today) })),
        projects: projects.filter((p) => roleOfProject.get(p.id) === role.id).map((p) => projectStand(p, projectItems(p))),
        open: items.filter((i) => i.role_id === role.id && !i.done_at && !i.someday && !i.maybe),
      };
    });

    return { loading, core, areaMoves, roleMoves, roleStats, checks };
  }, [areas, roles, projects, goals, items, completions, disciplines, checks, checkins, span, today, loading]);
}
