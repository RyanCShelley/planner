import type { Area, Goal, Item, Project } from "./types";

// The Tasks page (Ryan's design, 2026-12-22): every open task, grouped by his areas with General last, or by batch
// and project. A small menu narrows it to a day, this week, or what has no date.

const plus = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

/** Open tasks the page lists at all: not done, not parked in Someday or on a project's Maybe shelf. */
export const isListed = (i: Item) => !i.done_at && !i.someday && !i.maybe;

/** A dated subtask stands alone only where its main task isn't listed; next to it, it shows underneath instead. */
export function withoutNested(items: Item[]) {
  const ids = new Set(items.map((i) => i.id));
  return items.filter((i) => !i.parent_id || !ids.has(i.parent_id));
}

const byDue = (a: Item, b: Item) =>
  (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
  (a.due_time ?? "99").localeCompare(b.due_time ?? "99") ||
  (a.seq ?? 1e9) - (b.seq ?? 1e9) || a.created_at.localeCompare(b.created_at);

type Batchish = { id: string; name: string; subtitle: string | null; color: string; sort_order: number };
type GoalLink = Pick<Goal, "id" | "project_id">;

/** The project a task belongs to: its own, or its goal's. */
export function projectIdOf(i: Item, goals: GoalLink[]) {
  return i.project_id ?? (i.goal_id ? goals.find((g) => g.id === i.goal_id)?.project_id ?? null : null);
}

/** Where a task is filed: its project (own or its goal's), else its batch, else Unbatched. */
export function homeOf(i: Item, goals: GoalLink[], projects: Pick<Project, "id">[], batches: Pick<Batchish, "id">[]): string {
  const pid = projectIdOf(i, goals);
  if (pid && projects.some((p) => p.id === pid)) return `p:${pid}`;
  if (i.batch_id && batches.some((b) => b.id === i.batch_id)) return `b:${i.batch_id}`;
  return "unbatched";
}

// --- What shows -------------------------------------------------------------------------------------------

/** "day" is one picked day (Tomorrow, Friday…): only tasks due exactly then. Today and This week also hold what's late. */
export type TaskShow = "all" | "today" | "week" | "day" | "nodate";
export type TaskGrouping = "area" | "batch";
export type TaskView = { show: TaskShow; day: string; by: TaskGrouping; q: string };
export const DEFAULT_VIEW: TaskView = { show: "all", day: "", by: "area", q: "" };

/** Links from elsewhere in Helm (?show=…). */
export function viewFromShow(show: string | null, today: string): TaskView | null {
  switch (show) {
    case "today": case "overdue": return { ...DEFAULT_VIEW, show: "today" };
    case "tomorrow": return { ...DEFAULT_VIEW, show: "day", day: plus(today, 1) };
    case "week": case "next7": return { ...DEFAULT_VIEW, show: "week" };
    case "nodate": return { ...DEFAULT_VIEW, show: "nodate" };
    case "all": return DEFAULT_VIEW;
    case "unbatched": return { ...DEFAULT_VIEW, by: "batch" };
    default: return null;
  }
}

export function inShow(i: Item, v: Pick<TaskView, "show" | "day">, today: string, monday: string) {
  if (v.show === "all") return true;
  if (v.show === "nodate") return !i.due_date;
  if (!i.due_date) return false;
  if (v.show === "day") return i.due_date === v.day;
  return i.due_date <= (v.show === "today" ? today : plus(monday, 6));
}

/** The open tasks a view lists, soonest first. */
export function viewTasks(items: Item[], v: TaskView, today: string, monday: string): Item[] {
  const q = v.q.trim().toLowerCase();
  return withoutNested(items.filter((i) => isListed(i) && inShow(i, v, today, monday) && (!q || i.title.toLowerCase().includes(q)))).sort(byDue);
}

export type AreaGroup = { key: string; name: string; area: Area | null; items: Item[] };

/** One group per area in his order, then General: his General area together with everything that has no area. */
export function groupByAreas(items: Item[], areas: Area[]): AreaGroup[] {
  const general = areas.find((a) => a.name.trim().toLowerCase() === "general") ?? null;
  const groups: AreaGroup[] = [
    ...areas.filter((a) => a !== general).map((a) => ({ key: a.id, name: a.name, area: a, items: items.filter((i) => i.area_id === a.id) })),
    { key: "general", name: general?.name ?? "General", area: general,
      items: items.filter((i) => i.area_id === general?.id || !areas.some((a) => a.id === i.area_id)) },
  ];
  return groups.filter((g) => g.items.length);
}

/** Helm's line above the list: what is late, due today and waiting for Teamwork, over every open task. */
export function factsLine(items: Item[], today: string) {
  const open = withoutNested(items.filter(isListed));
  const late = open.filter((i) => i.due_date && i.due_date < today).length;
  const due = open.filter((i) => i.due_date === today).length;
  const work = open.filter((i) => i.work && !i.parent_id).length;
  const be = (n: number) => (n === 1 ? "is" : "are");
  const facts = [
    ...(late ? [`${late} ${be(late)} late`] : []),
    ...(due ? [`${due} ${be(due)} due today`] : []),
    ...(work ? [`${work} ${be(work)} waiting to move to Teamwork`] : []),
  ];
  if (!open.length) return "No open tasks. Add one whenever you're ready.";
  if (!late && !due) facts.unshift("nothing is late or due today");
  const text = facts.length > 2 ? `${facts.slice(0, -1).join(", ")}, and ${facts.at(-1)}` : facts.join(" and ");
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

// --- By batch and project ------------------------------------------------------------------------------------

export type TaskPart = { name: string; label: string; items: Item[] };
export type ListGroup = {
  key: string;
  kind: "batch" | "project" | "unbatched";
  name: string;
  subtitle: string;
  color: string | null;
  project: Project | null;
  parts: TaskPart[];
  count: number;
};

/** A project's parts in its approved order ("Part 2 · Demo the kitchen"); tasks with no part first, without a heading. */
function projectParts(project: Project, list: Item[]): TaskPart[] {
  const order = (project.chunk_order ?? []).map((c) => c.name);
  const parts = new Map<string, Item[]>();
  for (const i of [...list].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const name = (i.chunk ?? "").trim();
    parts.set(name, [...(parts.get(name) ?? []), i]);
  }
  const rank = (n: string) => (n === "" ? -1 : order.includes(n) ? order.indexOf(n) : order.length + [...parts.keys()].indexOf(n));
  return [...parts].sort(([a], [b]) => rank(a) - rank(b)).map(([name, its]) => ({
    name,
    label: !name ? "" : order.includes(name) ? `Part ${order.indexOf(name) + 1} · ${name}` : name,
    items: its.sort(byDue),
  }));
}

/** His batches in his order, then projects A–Z, then Unbatched. */
export function groupByHome(items: Item[], c: { goals: GoalLink[]; projects: Project[]; batches: Batchish[] }): ListGroup[] {
  const byHome = new Map<string, Item[]>();
  for (const i of items) {
    const home = homeOf(i, c.goals, c.projects, c.batches);
    byHome.set(home, [...(byHome.get(home) ?? []), i]);
  }
  const groups = [...byHome].map(([key, its]): ListGroup => {
    const flat = [{ name: "", label: "", items: [...its].sort(byDue) }];
    const b = c.batches.find((x) => `b:${x.id}` === key);
    if (b) return { key, kind: "batch", name: b.name, subtitle: b.subtitle ?? "", color: b.color, project: null, parts: flat, count: its.length };
    const p = c.projects.find((x) => `p:${x.id}` === key);
    if (p) return { key, kind: "project", name: p.title, subtitle: "Project", color: null, project: p, parts: projectParts(p, its), count: its.length };
    return { key, kind: "unbatched", name: "Unbatched", subtitle: "Not in a batch or project", color: null, project: null, parts: flat, count: its.length };
  });
  const kindRank = { batch: 0, project: 1, unbatched: 2 } as const;
  const batchRank = (g: ListGroup) => c.batches.findIndex((b) => `b:${b.id}` === g.key);
  return groups.sort((a, b) => kindRank[a.kind] - kindRank[b.kind] ||
    (a.kind === "batch" ? batchRank(a) - batchRank(b) : a.name.localeCompare(b.name)));
}

export type SmartFilter = "today" | "scheduled" | "all" | "flagged" | "urgent" | "recurring";

export type TaskSelection =
  | { kind: "smart"; filter: SmartFilter }
  | { kind: "inbox" }
  | { kind: "nodate" }
  | { kind: "teamwork" }
  | { kind: "unbatched" }
  | { kind: "batch"; id: string }
  | { kind: "project"; id: string }
  | { kind: "week" }
  | { kind: "completed" };

/** Whether a listed task matches one of the six Apple Reminders–style smart filters. */
export function matchesSmartFilter(i: Item, filter: SmartFilter, today: string): boolean {
  switch (filter) {
    case "today":
      return Boolean(i.due_date) && i.due_date! <= today;
    case "scheduled":
      return Boolean(i.due_date);
    case "all":
      return true;
    case "flagged":
      return Boolean(i.must) || i.picked_for === today;
    case "urgent":
      return (Boolean(i.due_date) && i.due_date! < today) || i.priority === 1;
    case "recurring":
      return Boolean(i.repeat) && i.repeat !== "never";
  }
}

/** Counts for the 6 smart filter tiles (subtasks nested under listed parents aren't double-counted). */
export function smartCounts(items: Item[], today: string): Record<SmartFilter, number> {
  const listed = items.filter(isListed);
  const count = (f: SmartFilter) => withoutNested(listed.filter((i) => matchesSmartFilter(i, f, today))).length;
  return {
    today: count("today"),
    scheduled: count("scheduled"),
    all: count("all"),
    flagged: count("flagged"),
    urgent: count("urgent"),
    recurring: count("recurring"),
  };
}

/** Map a ?show= / ?view= query string to a Reminders selection (returns null when unset). */
export function selectionFromParams(show: string | null, view: string | null): TaskSelection | null {
  if (view === "week") return { kind: "week" };
  switch (show) {
    case "today": return { kind: "smart", filter: "today" };
    case "overdue":
    case "urgent": return { kind: "smart", filter: "urgent" };
    case "scheduled":
    case "tomorrow":
    case "week":
    case "next7": return { kind: "smart", filter: "scheduled" };
    case "flagged": return { kind: "smart", filter: "flagged" };
    case "recurring": return { kind: "smart", filter: "recurring" };
    case "all": return { kind: "smart", filter: "all" };
    case "nodate": return { kind: "nodate" };
    case "inbox": return { kind: "inbox" };
    case "teamwork": return { kind: "teamwork" };
    case "unbatched": return { kind: "unbatched" };
    case "completed": return { kind: "completed" };
    default: return null;
  }
}

/** Open tasks matching a single Reminders smart filter or list, sorted soonest first. */
export function tasksForSelection(
  items: Item[],
  sel: TaskSelection,
  today: string,
  q: string,
  ctx: { goals: GoalLink[]; projects: Pick<Project, "id">[]; batches: Pick<Batchish, "id">[] },
): Item[] {
  const query = q.trim().toLowerCase();
  const listed = items.filter((i) => isListed(i) && (!query || i.title.toLowerCase().includes(query)));

  const matched = listed.filter((i) => {
    switch (sel.kind) {
      case "smart":
        return matchesSmartFilter(i, sel.filter, today);
      case "nodate":
        return !i.due_date;
      case "inbox":
        return !i.due_date && !i.work && homeOf(i, ctx.goals, ctx.projects, ctx.batches) === "unbatched";
      case "teamwork":
        return Boolean(i.work) && !i.parent_id;
      case "unbatched":
        return !i.parent_id && homeOf(i, ctx.goals, ctx.projects, ctx.batches) === "unbatched";
      case "batch":
        return homeOf(i, ctx.goals, ctx.projects, ctx.batches) === `b:${sel.id}`;
      case "project":
        return homeOf(i, ctx.goals, ctx.projects, ctx.batches) === `p:${sel.id}`;
      default:
        return false;
    }
  });

  return withoutNested(matched).sort(byDue);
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
