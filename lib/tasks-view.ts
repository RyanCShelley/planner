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
