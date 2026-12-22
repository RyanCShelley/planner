"use client";

// Tasks (Ryan's design, 2026-12-22): every open task in one card, grouped by his areas with General last. A tag names
// the project, batch or time. The count pill opens the few choices that used to be a toolbar: what shows, how it's
// grouped, the Week board, what's completed, and batches.

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Plus, Search, X } from "lucide-react";
import { AddTaskDialog, type AddWhen } from "@/components/add-task-dialog";
import { BatchAssistantDrawer } from "@/components/batch-assistant-drawer";
import { HelmCompass } from "@/components/brand/helm-compass";
import { ItemList } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { MenuButton } from "@/components/nav";
import { BatchEditor, TaskGroupList } from "@/components/task-groups";
import { WeekBoard } from "@/components/week-board";
import { addTasks } from "@/lib/auto-area";
import { fmtTime, toHours } from "@/lib/blocks";
import { useAreas, useBatches, useCompletedItems, useDayPicks, useGoals, useItems, useProjects } from "@/lib/data";
import { addDays, dayLabel, today, weekStart } from "@/lib/dates";
import { DEFAULT_VIEW, factsLine, groupByAreas, groupByHome, homeOf, isListed, viewFromShow, viewTasks, type TaskShow, type TaskView } from "@/lib/tasks-view";
import type { Item, TaskBatch } from "@/lib/types";
import { useMediaQuery } from "@/lib/use-media-query";
import { inWeek } from "@/lib/when";

type Page = "list" | "week" | "completed";
const SAVED_VIEW = "helm:tasks:view";
const SAVED_PAGE = "helm:tasks:page";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What a narrowed list says about itself, and what it says when it's empty. */
function describe(v: TaskView): [string, string] {
  switch (v.show) {
    case "today": return ["Showing what's due today or late.", "Nothing is due today."];
    case "week": return ["Showing what's due this week or late.", "Nothing is due this week."];
    case "day": return [`Showing what's due ${dayLabel(v.day)}.`, `Nothing is due ${dayLabel(v.day)}.`];
    case "nodate": return ["Showing what has no date.", "Every task has a date."];
    default: return ["", "No open tasks."];
  }
}

export default function TasksPage() {
  const t = today();
  const monday = weekStart(t);
  const desktop = useMediaQuery("(min-width: 768px)", null);
  const [page, setPage] = useState<Page>("list");
  const [view, setView] = useState<TaskView>(DEFAULT_VIEW);
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TaskBatch | "new" | null>(null);

  // Links from elsewhere (?show=today, ?view=week) win; otherwise the last choice in this session.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("close") === "1") { window.location.replace("/helm?close=1"); return; }
    const linked = viewFromShow(params.get("show"), today());
    if (linked) saveView(linked);
    else {
      const saved = JSON.parse(window.sessionStorage.getItem(SAVED_VIEW) ?? "null") as TaskView | null;
      if (saved && !(saved.show === "day" && saved.day < today())) setView({ ...DEFAULT_VIEW, ...saved, q: "" });
    }
    const wanted = params.get("view") ?? (linked ? "list" : window.sessionStorage.getItem(SAVED_PAGE));
    if (wanted === "week") setPage("week");
    if (params.has("show") || params.has("view")) window.history.replaceState(null, "", "/actions");
  }, []);
  function saveView(next: TaskView) {
    setView(next);
    window.sessionStorage.setItem(SAVED_VIEW, JSON.stringify(next));
  }
  const goTo = (next: Page) => { setPage(next); window.sessionStorage.setItem(SAVED_PAGE, next === "week" ? "week" : "list"); };

  const { areas, loading: areasLoading } = useAreas();
  const { items, loading: itemsLoading } = useItems();
  const { projects, loading: projectsLoading } = useProjects();
  const { goals, loading: goalsLoading } = useGoals();
  const { batches } = useBatches();
  const picks = useDayPicks(t);
  const ranks = useMemo(() => new Map(picks.filter((p) => !p.done_at).map((p, i) => [p.id, p.pick_rank ?? i + 1])), [picks]);

  const shown = useMemo(() => viewTasks(items, view, t, monday), [items, view, t, monday]);
  const byArea = useMemo(() => groupByAreas(shown, areas), [shown, areas]);
  const byHome = useMemo(() => groupByHome(shown, { goals, projects, batches }), [shown, goals, projects, batches]);
  const unbatched = useMemo(() => items.filter((i) => isListed(i) && !i.parent_id && homeOf(i, goals, projects, batches) === "unbatched"), [items, goals, projects, batches]);

  // Wait for everything the list is grouped and tagged by, rather than draw it and then move it.
  if (desktop === null || itemsLoading || projectsLoading || goalsLoading || areasLoading) return <div aria-busy="true" className="min-h-[60dvh]" />;

  /** Project or batch, or the time when it has neither. */
  const homeName = (i: Item) => {
    const home = homeOf(i, goals, projects, batches);
    return projects.find((p) => `p:${p.id}` === home)?.title ?? batches.find((b) => `b:${b.id}` === home)?.name ?? null;
  };
  const time = (i: Item) => (i.due_time ? fmtTime(toHours(i.due_time)) : null);

  const addWhen: AddWhen = view.show === "today" ? "today" : view.show === "week" ? "week" : view.show === "day" ? "date" : "none";
  // A task added under a batch is dated like the list it was added from, so it shows up right where he typed it.
  const addTo = (batchId: string, title: string) => {
    const dated: Partial<Item> = addWhen === "today" ? { due_date: t } : addWhen === "week" ? inWeek(monday) : addWhen === "date" ? { due_date: view.day } : {};
    return addTasks({ title, batch_id: batchId, ...dated });
  };
  const addHint = `${addWhen === "today" ? "Due today" : addWhen === "week" ? "Due this week" : addWhen === "date" ? `Due ${dayLabel(view.day)}` : "No date"}. Press Enter to add, Esc to close.`;
  const [says, empty] = describe(view);
  const subtitle = page === "week" ? "Week board" : page === "completed" ? "Completed" : view.by === "area" ? "Grouped by your areas" : "Grouped by batch and project";

  return (
    // An open task's card floats on the right (Mac); the list makes room so it stays readable beside it.
    <div className={`mx-auto space-y-3 pb-4 md:space-y-4 ${page === "week" ? "max-w-6xl" : "max-w-3xl"} ${openItem ? "lg:mr-[31rem]" : ""}`}>
      <header className="sticky top-0 z-30 -mx-4 -mt-4 flex items-center gap-2 bg-bg/95 px-3 pb-1 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur md:static md:mx-0 md:mt-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
        <MenuButton />
        <div className="min-w-0 flex-1">
          <h1 className="text-[21px] font-bold leading-6 tracking-[-0.02em] text-navy md:text-[34px] md:leading-10">Tasks</h1>
          <p className="text-[11px] font-medium text-muted md:text-sm">{subtitle}</p>
        </div>
        {desktop && page !== "week" && <SearchBox value={view.q} onChange={(q) => setView({ ...view, q })} />}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        {page === "list" ? (
          <OptionsPill count={shown.length} view={view} onView={saveView} unbatched={unbatched.length}
            onWeek={() => goTo("week")} onCompleted={() => goTo("completed")} onBatch={() => setDrawer(true)} onNewBatch={() => setEditing("new")} />
        ) : <button type="button" onClick={() => goTo("list")} className={pill}>Back to the list</button>}
      </div>

      {page === "week" ? <WeekBoard monday={monday} items={items} areas={areas} onOpen={setOpenItem} ranks={ranks} />
        : page === "completed" ? <Completed areas={areas} q={view.q} onOpen={setOpenItem} activeId={openItem?.id} />
        : (<>
          <div className="flex items-start gap-2.5">
            <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-primary text-white"><HelmCompass className="size-4" /></span>
            <p className="min-w-0 text-sm leading-5 text-navy">
              <span className="block text-[10px] font-bold uppercase leading-4 tracking-[0.12em] text-primary">Helm</span>
              {says || factsLine(items, t)}
              {says && <button type="button" onClick={() => saveView({ ...view, show: "all", day: "" })} className="-my-2 ml-1.5 min-h-9 font-semibold text-primary hover:underline">Show all</button>}
            </p>
          </div>

          <div className="rounded-[18px] border border-line bg-white px-3.5 py-3 md:px-5">
            {!shown.length ? <p className="py-4 text-center text-sm text-muted">{view.q.trim() ? "No tasks match your search." : empty}</p>
              : view.by === "area" ? (
                <div className="divide-y divide-line">
                  {byArea.map((g) => (
                    <section key={g.key} aria-label={g.name} className="py-3 first:pt-0 last:pb-0">
                      <h2 className="text-base font-bold text-navy">{g.name}</h2>
                      <ItemList items={g.items} areas={areas} onOpen={setOpenItem} activeId={openItem?.id} tagOf={(i) => homeName(i) ?? time(i)} flat />
                    </section>
                  ))}
                </div>
              ) : (
                <TaskGroupList groups={byHome} areas={areas} onOpen={setOpenItem} activeId={openItem?.id} tagOf={time}
                  onAutoBatch={() => setDrawer(true)} onEditBatch={setEditing} batches={batches} onAddTo={addTo} addHint={addHint} />
              )}
          </div>
          <button type="button" onClick={() => setAdding(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-white px-4 text-[13px] font-semibold text-primary hover:bg-primary-soft">
            <Plus className="size-4" aria-hidden="true" />Add a task
          </button>
        </>)}

      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
      {drawer && <BatchAssistantDrawer unbatched={unbatched} batches={batches} onClose={() => setDrawer(false)} />}
      {adding && <AddTaskDialog batches={batches} items={items} initialBatch="" initialWhen={addWhen} initialDate={view.show === "day" ? view.day : undefined} onClose={() => setAdding(false)} />}
      {editing && <BatchEditor batch={editing} nextSort={Math.max(0, ...batches.map((b) => b.sort_order)) + 1} onClose={() => setEditing(null)} />}
    </div>
  );
}

const pill = "inline-flex h-9 items-center gap-1 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-muted hover:text-navy";
const heading = "mb-1.5 text-xs font-semibold text-muted";
const choice = (on: boolean) => `min-h-10 rounded-[var(--radius-control)] border px-2 text-[13px] font-semibold ${on ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-navy hover:bg-surface-muted"}`;
const action = "flex min-h-10 w-full items-center justify-between rounded-[var(--radius-control)] px-2 text-left text-sm font-medium text-navy hover:bg-surface-muted";

/** "6 tasks": what shows, how it's grouped, and the other ways to look at tasks. */
function OptionsPill({ count, view, onView, unbatched, onWeek, onCompleted, onBatch, onNewBatch }: {
  count: number; view: TaskView; onView: (v: TaskView) => void; unbatched: number;
  onWeek: () => void; onCompleted: () => void; onBatch: () => void; onNewBatch: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", close); };
  }, [open]);
  const tomorrow = addDays(today(), 1);
  const shows: [string, TaskShow, string][] = [["All", "all", ""], ["Today", "today", ""], ["Tomorrow", "day", tomorrow], ["This week", "week", ""], ["No date", "nodate", ""]];
  const is = (show: TaskShow, day: string) => view.show === show && (show !== "day" || view.day === day);
  const otherDay = view.show === "day" && view.day !== tomorrow;
  const then = (fn: () => void) => () => { setOpen(false); fn(); };
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`${plural(count, "task")}. Change what shows`} onClick={() => setOpen(!open)} className={pill}>
        {plural(count, "task")}<ChevronDown className="size-3.5" aria-hidden="true" />
      </button>
      {open && (
        <div role="dialog" aria-label="What to show" className="absolute left-0 top-full z-40 mt-1.5 w-[min(20rem,calc(100vw-2rem))] space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-3 text-navy shadow-[0_12px_32px_rgba(11,36,54,0.14)]">
          <div>
            <p className={heading}>Show</p>
            <div role="group" aria-label="Show" className="grid grid-cols-3 gap-1.5">
              {shows.map(([label, show, day]) => (
                <button key={label} type="button" aria-pressed={is(show, day)} onClick={then(() => onView({ ...view, show, day }))} className={choice(is(show, day))}>{label}</button>
              ))}
              <label className={`${choice(otherDay)} relative grid cursor-pointer place-items-center focus-within:ring-2 focus-within:ring-primary`}>
                {otherDay ? dayLabel(view.day) : "Pick a day"}
                <input type="date" aria-label="Pick a day" min={today()} value={otherDay ? view.day : ""}
                  onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* The field itself still opens or takes typing. */ } }}
                  onChange={(e) => e.target.value && onView({ ...view, show: "day", day: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
              </label>
            </div>
          </div>
          <div>
            <p className={heading}>Group by</p>
            <div role="group" aria-label="Group by" className="grid grid-cols-2 gap-1.5">
              <button type="button" aria-pressed={view.by === "area"} onClick={then(() => onView({ ...view, by: "area" }))} className={choice(view.by === "area")}>Your areas</button>
              <button type="button" aria-pressed={view.by === "batch"} onClick={then(() => onView({ ...view, by: "batch" }))} className={choice(view.by === "batch")}>Batch and project</button>
            </div>
          </div>
          <div className="border-t border-line pt-1.5">
            <button type="button" onClick={then(onWeek)} className={action}>Week board</button>
            <button type="button" onClick={then(onCompleted)} className={action}>Completed</button>
            <button type="button" onClick={then(onBatch)} className={action}>Help me batch{unbatched > 0 && <span className="text-xs font-semibold text-muted">{unbatched} unbatched</span>}</button>
            <button type="button" onClick={then(onNewBatch)} className={action}>New batch</button>
          </div>
        </div>
      )}
    </div>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  return (
    <label className="flex h-10 w-56 items-center gap-2 rounded-full border border-line bg-white px-3.5 focus-within:border-primary">
      <Search className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Search" aria-label="Search tasks"
        className="w-full bg-white text-[13px] text-navy outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden" />
      {value && <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="text-muted hover:text-navy"><X className="size-3.5" aria-hidden="true" /></button>}
    </label>
  );
}

function Completed({ areas, q, onOpen, activeId }: {
  areas: ReturnType<typeof useAreas>["areas"]; q: string; onOpen: (i: Item) => void; activeId?: string | null;
}) {
  const { items, loading } = useCompletedItems(false);
  const words = q.trim().toLowerCase();
  if (loading) return <p role="status" className="px-1 text-sm text-muted">Loading completed tasks…</p>;
  return <ItemList items={items.filter((i) => !words || i.title.toLowerCase().includes(words))} areas={areas} onOpen={onOpen} activeId={activeId} empty="No completed tasks to show." />;
}
