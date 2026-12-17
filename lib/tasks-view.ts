import type { Goal, Item, Project } from "./types";

// The Tasks page (Teamwork-style, Ryan 2026-12-15): every open task, filtered by when it's due and grouped by
// project, then part. There is no Inbox: a task with no date is listed under "No date".

export type TaskFilter = "today" | "tomorrow" | "week" | "next7" | "overdue" | "nodate" | "all";

export const FILTERS: [TaskFilter, string][] = [
  ["today", "Today"], ["tomorrow", "Tomorrow"], ["week", "This week"], ["next7", "Next 7 days"],
  ["overdue", "Overdue"], ["nodate", "No date"], ["all", "All"],
];

const plus = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

/** Open tasks the page lists at all: not done, not parked in Someday or on a project's Maybe shelf. */
export const isListed = (i: Item) => !i.done_at && !i.someday && !i.maybe;

/** Does a task match a filter? `monday` is this week's Monday. */
export function inFilter(i: Item, f: TaskFilter, today: string, monday: string) {
  const due = i.due_date;
  switch (f) {
    case "all": return true;
    case "today": return !!due && due <= today; // overdue too, as in Teamwork
    case "tomorrow": return due === plus(today, 1);
    case "nodate": return !due;
    case "overdue": return !!due && due < today;
    case "week": return !!due && due >= monday && due <= plus(monday, 6);
    case "next7": return !!due && due >= today && due <= plus(today, 6);
  }
}

export function filterCounts(items: Item[], today: string, monday: string) {
  return Object.fromEntries(FILTERS.map(([f]) => [f, items.filter((i) => inFilter(i, f, today, monday)).length])) as Record<TaskFilter, number>;
}

export type TaskPart = { name: string; label: string; items: Item[] };
export type TaskGroup = { key: string; project: Project | null; parts: TaskPart[]; count: number };

const byDue = (a: Item, b: Item) =>
  (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
  (a.due_time ?? "99").localeCompare(b.due_time ?? "99") ||
  (a.seq ?? 1e9) - (b.seq ?? 1e9) || a.created_at.localeCompare(b.created_at);

/** The project a task belongs to: its own, or its goal's. */
export function projectIdOf(i: Item, goals: Pick<Goal, "id" | "project_id">[]) {
  return i.project_id ?? (i.goal_id ? goals.find((g) => g.id === i.goal_id)?.project_id ?? null : null);
}

/**
 * Groups tasks by project (the group with the soonest due task first; "Not in a project" last), then by part in
 * the project's approved order ("Part 2 · Demo the kitchen"); tasks with no part come first, without a heading.
 */
export function groupTasks(items: Item[], projects: Project[], goals: Pick<Goal, "id" | "project_id">[]): TaskGroup[] {
  const byProject = new Map<string, Item[]>();
  for (const i of items) {
    const pid = projectIdOf(i, goals);
    const key = pid && projects.some((p) => p.id === pid) ? pid : "";
    byProject.set(key, [...(byProject.get(key) ?? []), i]);
  }
  const groups = [...byProject].map(([key, list]): TaskGroup => {
    const project = projects.find((p) => p.id === key) ?? null;
    const order = (project?.chunk_order ?? []).map((c) => c.name);
    const parts = new Map<string, Item[]>();
    for (const i of [...list].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      const name = project ? (i.chunk ?? "").trim() : "";
      parts.set(name, [...(parts.get(name) ?? []), i]);
    }
    const rank = (n: string) => (n === "" ? -1 : order.includes(n) ? order.indexOf(n) : order.length + [...parts.keys()].indexOf(n));
    return {
      key: key || "none",
      project,
      count: list.length,
      parts: [...parts].sort(([a], [b]) => rank(a) - rank(b)).map(([name, its]) => ({
        name,
        label: !name ? "" : order.includes(name) ? `Part ${order.indexOf(name) + 1} · ${name}` : name,
        items: its.sort(byDue),
      })),
    };
  });
  const soonest = (g: TaskGroup) => g.parts.flatMap((p) => p.items).map((i) => i.due_date ?? "9999").sort()[0] ?? "9999";
  return groups.sort((a, b) => Number(!a.project) - Number(!b.project) || soonest(a).localeCompare(soonest(b)) ||
    (a.project?.title ?? "").localeCompare(b.project?.title ?? ""));
}

// --- Tasks page with batches (Ryan, 2026-12-16, docs/helm-redesign) ----------------------------------------
// Loose personal tasks sit in day-to-day batches (Home & Errands, Family…); longer work sits in projects.
// One "When" filter (Today, This week, Unbatched, All active), an optional batch/project, and Today's top 3.

export type TaskWhen = "today" | "week" | "unbatched" | "all" | "day";
export type TaskSort = "group" | "due" | "three" | "area";

export const WHENS: [TaskWhen, string][] = [["today", "Today"], ["week", "This week"], ["unbatched", "Unbatched"], ["all", "All active"]];
export const SORTS: [TaskSort, string][] = [["group", "Batch / Project A–Z"], ["due", "Due date"], ["three", "Today's top 3 first"], ["area", "Role / Area"]];

/** The old date chips (?show=…) map onto the new When filter, so Helm's links keep working. */
export function whenFromShow(show: string | null): TaskWhen | null {
  switch (show) {
    case "today": case "overdue": return "today";
    case "tomorrow": case "week": case "next7": return "week";
    case "nodate": case "all": return "all";
    case "unbatched": return "unbatched";
    default: return null;
  }
}

type Batchish = { id: string; name: string; subtitle: string | null; color: string; sort_order: number };
type GoalLink = Pick<Goal, "id" | "project_id">;

/** Where a task is grouped: its project (own or its goal's), else its batch, else Unbatched. */
export function homeOf(i: Item, goals: GoalLink[], projects: Pick<Project, "id">[], batches: Pick<Batchish, "id">[]): string {
  const pid = projectIdOf(i, goals);
  if (pid && projects.some((p) => p.id === pid)) return `p:${pid}`;
  if (i.batch_id && batches.some((b) => b.id === i.batch_id)) return `b:${i.batch_id}`;
  return "unbatched";
}

/** Due today or earlier (Today), or by this Sunday (This week); overdue shows in both, as in Teamwork. */
/** "day" = one picked day (Tomorrow, Fri…): only tasks due exactly then. Today also holds what's overdue. */
export function inWhen(i: Item, when: TaskWhen, today: string, monday: string, home: string, day = "") {
  if (when === "all") return true;
  if (when === "unbatched") return home === "unbatched";
  if (!i.due_date) return false;
  if (when === "day") return i.due_date === day;
  return when === "today" ? i.due_date <= today : i.due_date <= plus(monday, 6);
}

export type TaskView = { when: TaskWhen; group: string; three: boolean; q: string; day: string };
export const DEFAULT_VIEW: TaskView = { when: "today", group: "", three: false, q: "", day: "" };

/** Open tasks due on each date (the iPhone day strip's counts). */
export function countsByDay(items: Item[]) {
  const m = new Map<string, number>();
  for (const i of items) if (isListed(i) && i.due_date) m.set(i.due_date, (m.get(i.due_date) ?? 0) + 1);
  return m;
}

/** How many filters are on (the Filter button's badge). All active, no group and no Three count as off. */
export const filterCount = (v: TaskView) => Number(v.when !== "all") + Number(!!v.group) + Number(v.three);

export type ViewCtx = { today: string; monday: string; goals: GoalLink[]; projects: Project[]; batches: Batchish[]; picked: Set<string> };

/** The open tasks a view shows (before Today's top 3 is pulled out to the top). */
export function viewTasks(items: Item[], v: TaskView, c: ViewCtx): Item[] {
  const q = v.q.trim().toLowerCase();
  return items.filter(isListed).filter((i) => {
    const home = homeOf(i, c.goals, c.projects, c.batches);
    if (!inWhen(i, v.when, c.today, c.monday, home, v.day)) return false;
    if (v.group && home !== v.group) return false;
    if (v.three && !c.picked.has(i.id)) return false;
    return !q || i.title.toLowerCase().includes(q);
  });
}

/** Today's top 3 pins to the top while looking at Today (or the Three), unless a batch or search narrows the list. */
export const showsTopThree = (v: TaskView) => (v.when === "today" || v.three) && !v.group && !v.q.trim();

export type ListGroup = {
  key: string;
  kind: "batch" | "project" | "unbatched" | "area";
  name: string;
  subtitle: string;
  color: string | null;
  project: Project | null;
  parts: TaskPart[];
  count: number;
};

const soonestDue = (its: Item[]) => its.map((i) => i.due_date ?? "9999").sort()[0] ?? "9999";

function projectParts(project: Project | null, list: Item[], sortItems: (its: Item[]) => Item[]): TaskPart[] {
  const order = (project?.chunk_order ?? []).map((c) => c.name);
  const parts = new Map<string, Item[]>();
  for (const i of [...list].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const name = project ? (i.chunk ?? "").trim() : "";
    parts.set(name, [...(parts.get(name) ?? []), i]);
  }
  const rank = (n: string) => (n === "" ? -1 : order.includes(n) ? order.indexOf(n) : order.length + [...parts.keys()].indexOf(n));
  return [...parts].sort(([a], [b]) => rank(a) - rank(b)).map(([name, its]) => ({
    name,
    label: !name ? "" : order.includes(name) ? `Part ${order.indexOf(name) + 1} · ${name}` : name,
    items: sortItems(its),
  }));
}

/**
 * Groups for the list. By batch/project: his batches in his order, then projects A–Z, then Unbatched.
 * Due date: the group with the soonest task first. Today's top 3 first: same groups, picked tasks on top.
 * Role / Area: one group per area (in area order), Unassigned last.
 */
export function groupForList(items: Item[], sort: TaskSort, c: ViewCtx & {
  areas: { id: string; name: string; color: string }[]; ranks: Map<string, number>;
}): ListGroup[] {
  const sortItems = (its: Item[]) => {
    const sorted = [...its].sort(byDue);
    return sort === "three" ? sorted.sort((a, b) => (c.ranks.get(a.id) ?? 9) - (c.ranks.get(b.id) ?? 9)) : sorted;
  };
  if (sort === "area") {
    const byArea = new Map<string, Item[]>();
    for (const i of items) {
      const key = i.area_id && c.areas.some((a) => a.id === i.area_id) ? i.area_id : "";
      byArea.set(key, [...(byArea.get(key) ?? []), i]);
    }
    return [...byArea].map(([key, its]): ListGroup => {
      const area = c.areas.find((a) => a.id === key);
      return { key: key ? `a:${key}` : "a:none", kind: "area", name: area?.name ?? "No area", subtitle: "Area", color: null,
        project: null, parts: [{ name: "", label: "", items: sortItems(its) }], count: its.length };
    }).sort((a, b) => (a.key === "a:none" ? 1 : 0) - (b.key === "a:none" ? 1 : 0) ||
      c.areas.findIndex((x) => `a:${x.id}` === a.key) - c.areas.findIndex((x) => `a:${x.id}` === b.key));
  }
  const byHome = new Map<string, Item[]>();
  for (const i of items) {
    const home = homeOf(i, c.goals, c.projects, c.batches);
    byHome.set(home, [...(byHome.get(home) ?? []), i]);
  }
  const groups = [...byHome].map(([key, its]): ListGroup => {
    if (key.startsWith("b:")) {
      const b = c.batches.find((x) => `b:${x.id}` === key)!;
      return { key, kind: "batch", name: b.name, subtitle: b.subtitle ?? "", color: b.color, project: null,
        parts: [{ name: "", label: "", items: sortItems(its) }], count: its.length };
    }
    if (key.startsWith("p:")) {
      const p = c.projects.find((x) => `p:${x.id}` === key)!;
      return { key, kind: "project", name: p.title, subtitle: "Project", color: null, project: p,
        parts: projectParts(p, its, sortItems), count: its.length };
    }
    return { key, kind: "unbatched", name: "Unbatched", subtitle: "Not in a batch or project", color: null, project: null,
      parts: [{ name: "", label: "", items: sortItems(its) }], count: its.length };
  });
  const kindRank = { batch: 0, project: 1, unbatched: 2, area: 3 } as const;
  const batchRank = (g: ListGroup) => c.batches.findIndex((b) => `b:${b.id}` === g.key);
  if (sort === "due") {
    return groups.sort((a, b) => soonestDue(a.parts.flatMap((p) => p.items)).localeCompare(soonestDue(b.parts.flatMap((p) => p.items))) ||
      kindRank[a.kind] - kindRank[b.kind] || a.name.localeCompare(b.name));
  }
  return groups.sort((a, b) => kindRank[a.kind] - kindRank[b.kind] ||
    (a.kind === "batch" ? batchRank(a) - batchRank(b) : a.name.localeCompare(b.name)));
}

/** Counts for the iPhone summary strip. */
export function summaryCounts(items: Item[], c: ViewCtx) {
  const open = items.filter(isListed);
  const homes = new Map(open.map((i) => [i.id, homeOf(i, c.goals, c.projects, c.batches)]));
  return {
    today: open.filter((i) => inWhen(i, "today", c.today, c.monday, homes.get(i.id)!)).length,
    three: open.filter((i) => c.picked.has(i.id)).length,
    unbatched: open.filter((i) => homes.get(i.id) === "unbatched").length,
    all: open.length,
  };
}

/**
 * A light, local hint while typing a new task: the batch whose tasks share the most words with it.
 * No AI call; it learns from where he has already put things.
 */
export function suggestBatch(title: string, items: Item[], batches: Pick<Batchish, "id" | "name">[]): string | null {
  const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9$]{3,}/g) ?? []);
  const typed = words(title);
  if (!typed.size) return null;
  const score = new Map<string, number>();
  for (const b of batches) for (const w of words(b.name)) if (typed.has(w)) score.set(b.id, (score.get(b.id) ?? 0) + 2);
  for (const i of items) {
    if (!i.batch_id || !batches.some((b) => b.id === i.batch_id)) continue;
    let hits = 0;
    for (const w of words(i.title)) if (typed.has(w)) hits++;
    if (hits) score.set(i.batch_id, (score.get(i.batch_id) ?? 0) + hits);
  }
  const best = [...score].sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 1 ? best[0] : null;
}
