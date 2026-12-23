"use client";

// Tasks — Apple Reminders–inspired layout (Ryan, 2026-12-23):
// 2x3 Smart Filter grid (Today, Scheduled, All, Flagged, Urgent, Recurring) +
// My Lists (= Batches, Inbox, Teamwork, Unbatched) + Projects.
// One singular clean view at a time — never everything expanded at once.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  Calendar,
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  FolderKanban,
  Inbox,
  List,
  Pencil,
  Plus,
  Repeat,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { AddTaskDialog, type AddWhen } from "@/components/add-task-dialog";
import { BatchAssistantDrawer } from "@/components/batch-assistant-drawer";
import { ItemList } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { MenuButton } from "@/components/nav";
import { BatchEditor } from "@/components/task-groups";
import { WeekBoard } from "@/components/week-board";
import { fmtTime, toHours } from "@/lib/blocks";
import { useAreas, useBatches, useCompletedItems, useDayPicks, useGoals, useItems, useProjects } from "@/lib/data";
import { today, weekStart } from "@/lib/dates";
import {
  groupByHome,
  homeOf,
  isListed,
  selectionFromParams,
  smartCounts,
  tasksForSelection,
  withoutNested,
  type SmartFilter,
  type TaskSelection,
} from "@/lib/tasks-view";
import type { Item, TaskBatch } from "@/lib/types";
import { useMediaQuery } from "@/lib/use-media-query";

const SAVED_SEL = "helm:tasks:selection:v2";
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

type SmartMeta = {
  filter: SmartFilter;
  label: string;
  color: string;
  icon: typeof Calendar;
  empty: string;
};

const SMART_TILES: SmartMeta[] = [
  { filter: "today", label: "Today", color: "#1765C0", icon: Calendar, empty: "Nothing due today." },
  { filter: "scheduled", label: "Scheduled", color: "#E04F45", icon: CalendarClock, empty: "No scheduled tasks." },
  { filter: "all", label: "All", color: "#102337", icon: Inbox, empty: "No open tasks." },
  { filter: "flagged", label: "Flagged", color: "#E0821B", icon: Flag, empty: "No flagged tasks yet. Pin or mark a task Must do to flag it." },
  { filter: "urgent", label: "Urgent", color: "#DC2626", icon: AlertCircle, empty: "Nothing overdue or urgent." },
  { filter: "recurring", label: "Recurring", color: "#0D9488", icon: Repeat, empty: "No recurring tasks." },
];

function sameSelection(a: TaskSelection | null, b: TaskSelection): boolean {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === "smart" && b.kind === "smart") return a.filter === b.filter;
  if (a.kind === "batch" && b.kind === "batch") return a.id === b.id;
  if (a.kind === "project" && b.kind === "project") return a.id === b.id;
  return true;
}

export default function TasksPage() {
  const t = today();
  const monday = weekStart(t);
  const desktop = useMediaQuery("(min-width: 1024px)", null);

  // On mobile, null means the Reminders home (tiles + My Lists). On desktop, defaults to Today.
  const [selection, setSelection] = useState<TaskSelection | null>(null);
  const [prevSelection, setPrevSelection] = useState<TaskSelection>({ kind: "smart", filter: "today" });
  const [initialized, setInitialized] = useState(false);
  const [query, setQuery] = useState("");
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TaskBatch | "new" | null>(null);
  const [showEmptyLists, setShowEmptyLists] = useState(false);

  useEffect(() => {
    if (desktop === null || initialized) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("close") === "1") {
      window.location.replace("/helm?close=1");
      return;
    }
    const fromUrl = selectionFromParams(params.get("show"), params.get("view"));
    if (fromUrl) {
      setSelection(fromUrl);
      if (fromUrl.kind !== "completed") setPrevSelection(fromUrl);
      window.sessionStorage.setItem(SAVED_SEL, JSON.stringify(fromUrl));
    } else if (desktop) {
      const saved = JSON.parse(window.sessionStorage.getItem(SAVED_SEL) ?? "null") as TaskSelection | null;
      const initial = saved ?? { kind: "smart", filter: "today" };
      setSelection(initial);
      if (initial.kind !== "completed") setPrevSelection(initial);
    } else {
      // Mobile direct open starts on the clean 2x3 tiles + My Lists overview.
      setSelection(null);
    }
    setInitialized(true);
  }, [desktop, initialized]);

  function pick(next: TaskSelection | null) {
    if (selection && selection.kind !== "completed") setPrevSelection(selection);
    setSelection(next);
    if (next) {
      window.sessionStorage.setItem(SAVED_SEL, JSON.stringify(next));
      if (next.kind !== "completed") setPrevSelection(next);
    }
    if (typeof window !== "undefined" && window.location.search) {
      window.history.replaceState(null, "", "/actions");
    }
  }

  const { areas, loading: areasLoading } = useAreas();
  const { items, loading: itemsLoading } = useItems();
  const { projects, loading: projectsLoading } = useProjects();
  const { goals, loading: goalsLoading } = useGoals();
  const { batches } = useBatches();
  const picks = useDayPicks(t);
  const ranks = useMemo(
    () => new Map(picks.filter((p) => !p.done_at).map((p, i) => [p.id, p.pick_rank ?? i + 1])),
    [picks],
  );

  const ctx = useMemo(() => ({ goals, projects, batches }), [goals, projects, batches]);
  const counts = useMemo(() => smartCounts(items, t), [items, t]);
  const listed = useMemo(() => items.filter(isListed), [items]);
  const topLevelListed = useMemo(() => withoutNested(listed), [listed]);

  const inboxCount = useMemo(
    () =>
      withoutNested(
        listed.filter((i) => !i.due_date && !i.work && homeOf(i, goals, projects, batches) === "unbatched"),
      ).length,
    [listed, goals, projects, batches],
  );
  const teamworkCount = useMemo(() => listed.filter((i) => Boolean(i.work) && !i.parent_id).length, [listed]);
  const unbatched = useMemo(
    () => listed.filter((i) => !i.parent_id && homeOf(i, goals, projects, batches) === "unbatched"),
    [listed, goals, projects, batches],
  );

  const batchCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const i of topLevelListed) {
      const h = homeOf(i, goals, projects, batches);
      if (h.startsWith("b:")) map.set(h.slice(2), (map.get(h.slice(2)) ?? 0) + 1);
    }
    return map;
  }, [topLevelListed, goals, projects, batches]);

  const activeProjectsWithCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const i of topLevelListed) {
      const h = homeOf(i, goals, projects, batches);
      if (h.startsWith("p:")) map.set(h.slice(2), (map.get(h.slice(2)) ?? 0) + 1);
    }
    return projects
      .filter((p) => p.status !== "done" && (map.get(p.id) ?? 0) > 0)
      .map((p) => ({ project: p, count: map.get(p.id) ?? 0 }))
      .sort((a, b) => a.project.title.localeCompare(b.project.title));
  }, [topLevelListed, goals, projects, batches]);

  const activeSelection: TaskSelection | null = selection ?? (desktop ? { kind: "smart", filter: "today" } : null);

  // If the user types in search on mobile while on the home view, show All matching tasks automatically.
  const effectiveSelection: TaskSelection | null =
    query.trim() && !activeSelection ? { kind: "smart", filter: "all" } : activeSelection;

  const shown = useMemo(
    () => (effectiveSelection ? tasksForSelection(items, effectiveSelection, t, query, ctx) : []),
    [items, effectiveSelection, t, query, ctx],
  );

  const projectParts = useMemo(() => {
    if (effectiveSelection?.kind !== "project") return null;
    const grouped = groupByHome(shown, ctx);
    return grouped[0]?.parts ?? null;
  }, [effectiveSelection, shown, ctx]);

  if (desktop === null || !initialized || itemsLoading || projectsLoading || goalsLoading || areasLoading) {
    return <div aria-busy="true" className="min-h-[60dvh]" />;
  }

  /** Concise single factual tag on each row: project/batch name, else time. */
  const homeName = (i: Item) => {
    const home = homeOf(i, goals, projects, batches);
    return projects.find((p) => `p:${p.id}` === home)?.title ?? batches.find((b) => `b:${b.id}` === home)?.name ?? null;
  };
  const timeOf = (i: Item) => (i.due_time ? fmtTime(toHours(i.due_time)) : null);
  const tagOf = (i: Item) => {
    if (effectiveSelection?.kind === "batch" || effectiveSelection?.kind === "project") return timeOf(i);
    return homeName(i) ?? timeOf(i);
  };

  // Describe active list header (title, accent color, empty state, default AddTaskDialog preset)
  const describeActive = (sel: TaskSelection): { title: string; color: string; empty: string; addWhen: AddWhen; initialBatch: string } => {
    switch (sel.kind) {
      case "smart": {
        const meta = SMART_TILES.find((m) => m.filter === sel.filter)!;
        return {
          title: meta.label,
          color: meta.color,
          empty: meta.empty,
          addWhen: sel.filter === "today" ? "today" : "none",
          initialBatch: "",
        };
      }
      case "inbox":
        return { title: "Inbox", color: "#1765C0", empty: "Inbox is clear.", addWhen: "none", initialBatch: "" };
      case "nodate":
        return { title: "No date", color: "#4D6278", empty: "Every task has a date.", addWhen: "none", initialBatch: "" };
      case "teamwork":
        return { title: "Teamwork", color: "#4F46E5", empty: "No tasks waiting to move to Teamwork.", addWhen: "none", initialBatch: "" };
      case "unbatched":
        return { title: "Unbatched", color: "#4D6278", empty: "Every task is in a list or project.", addWhen: "none", initialBatch: "" };
      case "batch": {
        const b = batches.find((x) => x.id === sel.id);
        return {
          title: b?.name ?? "List",
          color: b?.color ?? "#1765C0",
          empty: "Nothing in this list yet.",
          addWhen: "none",
          initialBatch: b?.id ?? "",
        };
      }
      case "project": {
        const p = projects.find((x) => x.id === sel.id);
        return {
          title: p?.title ?? "Project",
          color: "#1765C0",
          empty: "No open tasks in this project.",
          addWhen: "none",
          initialBatch: "",
        };
      }
      case "week":
        return { title: "Week board", color: "#1765C0", empty: "", addWhen: "week", initialBatch: "" };
      case "completed":
        return { title: "Completed", color: "#1F7A52", empty: "Nothing completed yet.", addWhen: "none", initialBatch: "" };
    }
  };

  const activeInfo = effectiveSelection ? describeActive(effectiveSelection) : null;
  const activeBatch =
    effectiveSelection?.kind === "batch" ? batches.find((b) => b.id === effectiveSelection.id) ?? null : null;
  const activeProject =
    effectiveSelection?.kind === "project" ? projects.find((p) => p.id === effectiveSelection.id) ?? null : null;

  const showSidebar = desktop || !effectiveSelection;
  const showDetail = desktop || Boolean(effectiveSelection);

  return (
    <div className={`mx-auto pb-12 ${effectiveSelection?.kind === "week" ? "max-w-6xl" : "max-w-6xl"} ${openItem ? "lg:mr-[30rem]" : ""}`}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[296px_minmax(0,1fr)]">
        {/* ================= LEFT RAIL / IPHONE HOME (SMART TILES + MY LISTS) ================= */}
        {showSidebar && (
          <aside aria-label="Task lists" className="min-w-0 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <MenuButton />
                <h1 className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-navy lg:text-[26px]">
                  Tasks
                </h1>
              </div>
              <button
                type="button"
                onClick={() => setAdding(true)}
                aria-label="Add a task"
                className="inline-flex h-9 items-center gap-1 rounded-full bg-primary px-3.5 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(23,101,192,0.22)] hover:bg-[var(--primary-hover)] lg:hidden"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                New
              </button>
            </div>

            {/* Search */}
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tasks"
                aria-label="Search tasks"
                className="h-10 w-full rounded-full border border-line bg-white pl-10 pr-8 text-sm text-navy outline-none focus:border-primary"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-navy"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </label>

            {/* 2x3 Smart Filter Tiles (Today, Scheduled, All, Flagged, Urgent, Recurring) */}
            <div role="region" aria-label="Smart filters" className="grid grid-cols-2 gap-2.5">
              {SMART_TILES.map((tile) => {
                const Icon = tile.icon;
                const sel: TaskSelection = { kind: "smart", filter: tile.filter };
                const active = desktop && sameSelection(effectiveSelection, sel);
                const n = counts[tile.filter];
                return (
                  <button
                    key={tile.filter}
                    type="button"
                    onClick={() => pick(sel)}
                    aria-label={`${tile.label} ${n}`}
                    aria-pressed={active}
                    className={`flex flex-col justify-between rounded-[18px] border p-3 text-left transition ${
                      active
                        ? "border-primary bg-primary-soft/60 shadow-[0_0_0_1px_var(--primary)]"
                        : "border-line bg-white hover:border-primary/40 shadow-[0_1px_2px_rgba(16,35,55,0.03)]"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        className="grid size-8 shrink-0 place-items-center rounded-full text-white"
                        style={{ backgroundColor: tile.color }}
                      >
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="text-[22px] font-bold leading-none tabular-nums text-navy">
                        {n}
                      </span>
                    </div>
                    <span className="mt-2.5 truncate text-[13px] font-semibold text-navy">
                      {tile.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* My Lists (= Batches + Inbox + Teamwork + Unbatched) */}
            <section aria-labelledby="my-lists-heading" className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 id="my-lists-heading" className="text-xs font-bold uppercase tracking-[0.08em] text-muted">
                  My Lists
                </h2>
                <button
                  type="button"
                  onClick={() => setEditing("new")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Add list
                </button>
              </div>

              <div className="overflow-hidden rounded-[18px] border border-line bg-white shadow-[0_1px_2px_rgba(16,35,55,0.03)]">
                <ul className="divide-y divide-line/80">
                  {/* Inbox */}
                  <ListRow
                    icon={<Inbox className="size-4" aria-hidden="true" />}
                    color="#1765C0"
                    label="Inbox"
                    count={inboxCount}
                    active={desktop && sameSelection(effectiveSelection, { kind: "inbox" })}
                    onClick={() => pick({ kind: "inbox" })}
                  />

                  {/* Teamwork */}
                  {teamworkCount > 0 && (
                    <ListRow
                      icon={<Briefcase className="size-4" aria-hidden="true" />}
                      color="#4F46E5"
                      label="Teamwork"
                      count={teamworkCount}
                      active={desktop && sameSelection(effectiveSelection, { kind: "teamwork" })}
                      onClick={() => pick({ kind: "teamwork" })}
                    />
                  )}

                  {/* Ryan's Batches — hide empty temporary groupings by default unless expanded or selected */}
                  {(() => {
                    const isSelectedBatch = (id: string) =>
                      effectiveSelection?.kind === "batch" && effectiveSelection.id === id;
                    const visibleBatches = batches.filter(
                      (b) => showEmptyLists || (batchCounts.get(b.id) ?? 0) > 0 || isSelectedBatch(b.id),
                    );
                    const hiddenEmptyCount = batches.filter(
                      (b) => (batchCounts.get(b.id) ?? 0) === 0 && !isSelectedBatch(b.id),
                    ).length;
                    return (
                      <>
                        {visibleBatches.map((b) => {
                          const sel: TaskSelection = { kind: "batch", id: b.id };
                          const active = desktop && sameSelection(effectiveSelection, sel);
                          return (
                            <ListRow
                              key={b.id}
                              icon={<List className="size-4" aria-hidden="true" />}
                              color={b.color || "#1765C0"}
                              label={b.name}
                              count={batchCounts.get(b.id) ?? 0}
                              active={active}
                              onClick={() => pick(sel)}
                            />
                          );
                        })}
                        {hiddenEmptyCount > 0 && (
                          <li>
                            <button
                              type="button"
                              onClick={() => setShowEmptyLists((v) => !v)}
                              aria-expanded={showEmptyLists}
                              className="flex min-h-10 w-full items-center justify-between px-4 py-2 text-xs font-semibold text-muted transition hover:bg-bg/70 hover:text-navy"
                            >
                              <span>
                                {showEmptyLists
                                  ? "Hide empty lists"
                                  : `Show ${hiddenEmptyCount} empty ${hiddenEmptyCount === 1 ? "list" : "lists"}`}
                              </span>
                              <span className="tabular-nums text-[11px]">{hiddenEmptyCount}</span>
                            </button>
                          </li>
                        )}
                      </>
                    );
                  })()}

                  {/* Unbatched (if any loose open tasks) */}
                  {unbatched.length > 0 && (
                    <ListRow
                      icon={<Sparkles className="size-4" aria-hidden="true" />}
                      color="#64748B"
                      label="Unbatched"
                      count={unbatched.length}
                      active={desktop && sameSelection(effectiveSelection, { kind: "unbatched" })}
                      onClick={() => pick({ kind: "unbatched" })}
                    />
                  )}
                </ul>
              </div>
            </section>

            {/* Projects with open tasks */}
            {activeProjectsWithCounts.length > 0 && (
              <section aria-labelledby="project-lists-heading" className="space-y-2">
                <h2 id="project-lists-heading" className="px-1 text-xs font-bold uppercase tracking-[0.08em] text-muted">
                  Projects
                </h2>
                <div className="overflow-hidden rounded-[18px] border border-line bg-white shadow-[0_1px_2px_rgba(16,35,55,0.03)]">
                  <ul className="divide-y divide-line/80">
                    {activeProjectsWithCounts.map(({ project, count }) => {
                      const sel: TaskSelection = { kind: "project", id: project.id };
                      return (
                        <ListRow
                          key={project.id}
                          icon={<FolderKanban className="size-4" aria-hidden="true" />}
                          color="#1765C0"
                          label={project.title}
                          count={count}
                          active={desktop && sameSelection(effectiveSelection, sel)}
                          onClick={() => pick(sel)}
                        />
                      );
                    })}
                  </ul>
                </div>
              </section>
            )}

            {/* Utility views: Week board & Completed */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => pick({ kind: "week" })}
                className={`inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full border text-xs font-semibold transition ${
                  desktop && effectiveSelection?.kind === "week"
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-line bg-white text-navy hover:border-primary/40"
                }`}
              >
                <CalendarRange className="size-3.5" aria-hidden="true" />
                Week board
              </button>
              <button
                type="button"
                onClick={() => pick({ kind: "completed" })}
                className={`inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full border text-xs font-semibold transition ${
                  desktop && effectiveSelection?.kind === "completed"
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-line bg-white text-navy hover:border-primary/40"
                }`}
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Completed
              </button>
            </div>
          </aside>
        )}

        {/* ================= RIGHT PANE / DRILL-IN SINGLE LIST ================= */}
        {showDetail && effectiveSelection && activeInfo && (
          <div className="min-w-0 space-y-4">
            {/* Back button & breadcrumb on iPhone / iPad */}
            {!desktop && (
              <div className="flex items-center gap-2">
                <MenuButton />
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    pick(null);
                  }}
                  className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-white px-3 text-xs font-semibold text-primary hover:bg-primary-soft"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  Lists
                </button>
                <h1 className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Tasks</h1>
              </div>
            )}

            {/* Header for the single active filter/list */}
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-baseline gap-2.5">
                <h2
                  className="truncate text-[28px] font-bold leading-tight tracking-[-0.02em]"
                  style={{ color: activeInfo.color }}
                >
                  {activeInfo.title}
                </h2>
                {effectiveSelection.kind !== "week" && effectiveSelection.kind !== "completed" && (
                  <span
                    data-testid="tasks-count"
                    className="shrink-0 rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-muted"
                  >
                    {plural(shown.length, "task")}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {effectiveSelection.kind === "unbatched" && unbatched.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDrawer(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-soft px-3.5 text-xs font-semibold text-primary hover:bg-[#D8EAFC]"
                  >
                    <Sparkles className="size-3.5" aria-hidden="true" />
                    Auto-batch these {unbatched.length}
                  </button>
                )}
                {activeBatch && (
                  <button
                    type="button"
                    onClick={() => setEditing(activeBatch)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-navy hover:border-primary"
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                    Edit list
                  </button>
                )}
                {activeProject && (
                  <Link
                    href={`/projects/${activeProject.id}`}
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-primary hover:border-primary"
                  >
                    Open project →
                  </Link>
                )}
                {effectiveSelection.kind === "completed" && (
                  <button
                    type="button"
                    onClick={() => pick(prevSelection)}
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-primary hover:border-primary"
                  >
                    Back to the list
                  </button>
                )}
                {effectiveSelection.kind !== "week" && effectiveSelection.kind !== "completed" && (
                  <button
                    type="button"
                    onClick={() => setAdding(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(23,101,192,0.22)] hover:bg-[var(--primary-hover)]"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Add a task
                  </button>
                )}
              </div>
            </header>

            {/* Content body */}
            {effectiveSelection.kind === "week" ? (
              <WeekBoard monday={monday} items={items} areas={areas} onOpen={setOpenItem} ranks={ranks} />
            ) : effectiveSelection.kind === "completed" ? (
              <Completed areas={areas} q={query} onOpen={setOpenItem} activeId={openItem?.id} />
            ) : (
              <section
                aria-label={activeInfo.title}
                className="rounded-[20px] border border-line bg-white px-4 py-3 shadow-[0_1px_3px_rgba(16,35,55,0.03)] md:px-5"
              >
                {shown.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted">
                    {query.trim() ? "No tasks match your search." : activeInfo.empty}
                  </p>
                ) : projectParts && projectParts.some((p) => p.label) ? (
                  <div className="divide-y divide-line">
                    {projectParts.map((part) => (
                      <div key={part.name || "main"} className="py-3 first:pt-0 last:pb-0">
                        {part.label && (
                          <h3 className="mb-1 text-xs font-bold uppercase tracking-[0.06em] text-muted">
                            {part.label}
                          </h3>
                        )}
                        <ItemList
                          items={part.items}
                          areas={areas}
                          onOpen={setOpenItem}
                          activeId={openItem?.id}
                          tagOf={tagOf}
                          flat
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <ItemList
                    items={shown}
                    areas={areas}
                    onOpen={setOpenItem}
                    activeId={openItem?.id}
                    tagOf={tagOf}
                    flat
                  />
                )}
              </section>
            )}
          </div>
        )}
      </div>

      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
      {drawer && <BatchAssistantDrawer unbatched={unbatched} batches={batches} onClose={() => setDrawer(false)} />}
      {adding && (
        <AddTaskDialog
          batches={batches}
          items={items}
          initialBatch={activeInfo?.initialBatch ?? ""}
          initialWhen={activeInfo?.addWhen ?? "none"}
          onClose={() => setAdding(false)}
        />
      )}
      {editing && (
        <BatchEditor
          batch={editing}
          nextSort={Math.max(0, ...batches.map((b) => b.sort_order)) + 1}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function ListRow({
  icon,
  color,
  label,
  count,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  color: string;
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <li className={`transition ${active ? "bg-primary-soft/75" : "hover:bg-bg/70"}`}>
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? "true" : undefined}
        className="flex min-h-12 w-full min-w-0 items-center gap-3 px-3.5 py-2 text-left"
      >
        <span
          className="grid size-7 shrink-0 place-items-center rounded-full text-white"
          style={{ backgroundColor: color }}
        >
          {icon}
        </span>
        <span className={`min-w-0 flex-1 truncate text-sm font-semibold ${active ? "text-primary" : "text-navy"}`}>
          {label}
        </span>
        <span className="shrink-0 text-sm font-semibold tabular-nums text-muted">{count}</span>
        <ChevronRight className="size-4 shrink-0 text-muted/60 lg:hidden" aria-hidden="true" />
      </button>
    </li>
  );
}

function Completed({
  areas,
  q,
  onOpen,
  activeId,
}: {
  areas: ReturnType<typeof useAreas>["areas"];
  q: string;
  onOpen: (i: Item) => void;
  activeId?: string;
}) {
  const { items, loading } = useCompletedItems(false);
  const shown = useMemo(() => {
    const query = q.trim().toLowerCase();
    return query ? items.filter((i) => i.title.toLowerCase().includes(query)) : items;
  }, [items, q]);
  return (
    <section
      aria-label="Completed"
      className="rounded-[20px] border border-line bg-white px-4 py-3 shadow-[0_1px_3px_rgba(16,35,55,0.03)] md:px-5"
    >
      {loading ? (
        <p className="py-6 text-center text-sm text-muted">Loading completed tasks…</p>
      ) : shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">
          {q.trim() ? "No completed tasks match your search." : "Nothing completed yet."}
        </p>
      ) : (
        <ItemList items={shown} areas={areas} onOpen={onOpen} activeId={activeId} flat />
      )}
    </section>
  );
}
