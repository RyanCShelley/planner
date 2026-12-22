"use client";

// Tasks (Ryan, 2026-12-16, docs/helm-redesign): Helm holds his personal life; SMA work lives in Teamwork.
// Loose tasks sit in day-to-day batches (Home & Errands, Family, Money & Admin, Personal Growth, plus his own);
// longer work sits in projects. Today's top 3 (the day's picks) pins to the top of Today. One quiet toolbar:
// search, sort, filter, Help me batch, Add task. The Week board (plan the days) stays one tab away.

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, CalendarDays, Check, ChevronDown, Filter, Plus, Search, Sparkles, X } from "lucide-react";
import { AddTaskDialog, type AddWhen } from "@/components/add-task-dialog";
import { BatchAssistantDrawer } from "@/components/batch-assistant-drawer";
import { CompletedTasks, ItemList } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { BatchEditor, NewBatchButton, TaskGroupList, TopThree, type Tag } from "@/components/task-groups";
import { Segmented } from "@/components/ui/segmented";
import { WeekBoard } from "@/components/week-board";
import { pickForDay, useAreas, useBatches, useCompletedItems, useDayPicks, useGoals, useItems, useProjects } from "@/lib/data";
import { addDays, dayLabel, today, weekStart } from "@/lib/dates";
import { addTasks } from "@/lib/auto-area";
import { inWeek } from "@/lib/when";
import {
  DEFAULT_VIEW, SORTS, WHENS, countsByDay, filterCount, groupForList, homeOf, isListed, showsTopThree, summaryCounts, viewTasks, whenFromShow,
  type TaskSort, type TaskView, type TaskWhen,
} from "@/lib/tasks-view";
import { useMediaQuery } from "@/lib/use-media-query";
import type { Item, TaskBatch } from "@/lib/types";

type Tab = "active" | "completed" | "week";
type Saved = "today" | "week" | "unbatched" | "three" | "all" | "day";

const SAVED: [Saved, string][] = [["today", "Today"], ["week", "This week"], ["unbatched", "Unbatched"], ["three", "Today's top 3"], ["all", "All active"]];
const savedOf = (v: TaskView): Saved => (v.three ? "three" : v.when);
const dayView = (day: string): TaskView => ({ ...DEFAULT_VIEW, when: "day", day });
const viewOf = (s: Saved): TaskView => (s === "three" ? { ...DEFAULT_VIEW, when: "all", three: true } : { ...DEFAULT_VIEW, when: s });
const NAVY = "#0B2436";

const EMPTY: Record<TaskWhen, string> = {
  today: "Nothing else due today.",
  week: "Nothing due this week.",
  unbatched: "Every loose task is in a batch.",
  all: "No open tasks.",
  day: "Nothing due that day.",
};

const toolbarButton = "inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-white px-3 text-[13px] font-semibold text-navy hover:bg-surface-muted";

/** A popover that closes on an outside click or Escape. */
function usePopover() {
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
  return { open, setOpen, ref };
}
const popoverBox = "absolute right-0 top-full z-30 mt-1.5 rounded-[var(--radius-card)] border border-line bg-white p-3 text-navy shadow-[0_12px_32px_rgba(11,36,54,0.14)]";

export default function TasksPage() {
  const t = today();
  const monday = weekStart(t);
  const desktop = useMediaQuery("(min-width: 768px)", null);
  const [tab, setTab] = useState<Tab>("active");
  const [view, setView] = useState<TaskView>(DEFAULT_VIEW);
  const [sort, setSort] = useState<TaskSort>("group");
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TaskBatch | "new" | null>(null);

  // Helm's counts link here with ?show=overdue etc.; the last choice is remembered for the session.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("close") === "1") { window.location.replace("/helm?close=1"); return; }
    const when = whenFromShow(params.get("show")) ?? (window.sessionStorage.getItem("helm:tasks:when") as TaskWhen | null);
    const three = !params.get("show") && window.sessionStorage.getItem("helm:tasks:three") === "1";
    const day = window.sessionStorage.getItem("helm:tasks:day") ?? "";
    if (!params.get("show") && when === "day" && day > today()) setView(dayView(day));
    else if (params.get("show") === "tomorrow") setView(dayView(addDays(today(), 1)));
    else if (when && WHENS.some(([w]) => w === when)) {
      setView({ ...DEFAULT_VIEW, when, three });
      window.sessionStorage.setItem("helm:tasks:when", when);
      window.sessionStorage.setItem("helm:tasks:three", three ? "1" : "0");
    }
    const v = params.get("view") ?? window.sessionStorage.getItem("helm:tasks:tab");
    if (v === "week") setTab("week");
    if (params.has("show") || params.has("view")) window.history.replaceState(null, "", "/actions");
  }, []);
  const changeView = (next: TaskView) => {
    setView(next);
    window.sessionStorage.setItem("helm:tasks:when", next.when);
    window.sessionStorage.setItem("helm:tasks:three", next.three ? "1" : "0");
    window.sessionStorage.setItem("helm:tasks:day", next.day);
  };
  const chooseTab = (next: Tab) => { setTab(next); window.sessionStorage.setItem("helm:tasks:tab", next === "week" ? "week" : "list"); };

  const { areas } = useAreas();
  const { items, loading: itemsLoading } = useItems();
  const { projects, loading: projectsLoading } = useProjects();
  const { goals, loading: goalsLoading } = useGoals();
  const { batches } = useBatches();
  const picks = useDayPicks(t);
  const top = useMemo(() => picks.filter((p) => !p.done_at).sort((a, b) => (a.pick_rank ?? 9) - (b.pick_rank ?? 9)).slice(0, 3), [picks]);
  const ranks = useMemo(() => new Map(top.map((p, i) => [p.id, p.pick_rank ?? i + 1])), [top]);
  const ctx = useMemo(() => ({ today: t, monday, goals, projects, batches, picked: new Set(top.map((p) => p.id)) }), [t, monday, goals, projects, batches, top]);

  const shown = useMemo(() => viewTasks(items, view, ctx), [items, view, ctx]);
  const pinTop = tab === "active" && showsTopThree(view);
  const rest = useMemo(() => (view.three ? [] : pinTop ? shown.filter((i) => !ranks.has(i.id)) : shown), [view.three, pinTop, shown, ranks]);
  const groups = useMemo(() => groupForList(rest, sort, { ...ctx, areas, ranks }), [rest, sort, ctx, areas, ranks]);
  const unbatched = useMemo(() => items.filter((i) => isListed(i) && homeOf(i, goals, projects, batches) === "unbatched"), [items, goals, projects, batches]);
  const counts = useMemo(() => summaryCounts(items, ctx), [items, ctx]);
  const byDay = useMemo(() => countsByDay(items), [items]);

  const tagOf = (i: Item): Tag | null => {
    const home = homeOf(i, goals, projects, batches);
    if (home.startsWith("p:")) return { label: projects.find((p) => `p:${p.id}` === home)!.title, color: NAVY };
    if (home.startsWith("b:")) { const b = batches.find((x) => `b:${x.id}` === home)!; return { label: b.name, color: b.color }; }
    return null;
  };
  const pin = (i: Item) => void pickForDay(i, t, picks.filter((p) => !p.done_at));
  const results = (pinTop && !view.three ? top.length : 0) + rest.length;
  const savedLabel = view.when === "day" ? dayLabel(view.day) : SAVED.find(([s]) => s === savedOf(view))![1];
  const addWhen: AddWhen = view.when === "today" ? "today" : view.when === "week" ? "week" : view.when === "day" ? "date" : "none";
  const addBatch = view.group.startsWith("b:") ? view.group.slice(2) : "";
  // + Add task under a batch: dated like the view it was added from, so it shows up right where he typed it.
  const addTo = (batchId: string, title: string) => {
    const dated: Partial<Item> = addWhen === "today" ? { due_date: t } : addWhen === "week" ? inWeek(monday) : addWhen === "date" ? { due_date: view.day } : {};
    return addTasks({ title, batch_id: batchId, ...dated });
  };
  const addHint = addWhen === "today" ? "Due today. Press Enter to add, Esc to close." : addWhen === "week" ? "Due this week. Press Enter to add, Esc to close."
    : addWhen === "date" ? `Due ${dayLabel(view.day)}. Press Enter to add, Esc to close.` : "No date. Press Enter to add, Esc to close.";
  const nextSort = Math.max(0, ...batches.map((b) => b.sort_order)) + 1;

  const dialogs = (<>
    <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
    {drawer && <BatchAssistantDrawer unbatched={unbatched} batches={batches} onClose={() => setDrawer(false)} />}
    {adding && <AddTaskDialog batches={batches} items={items} initialBatch={addBatch} initialWhen={addWhen} initialDate={view.when === "day" ? view.day : undefined} onClose={() => setAdding(false)} />}
    {editing && <BatchEditor batch={editing} nextSort={nextSort} onClose={() => setEditing(null)} />}
  </>);

  const list = (
    <TaskGroupList groups={groups} areas={areas} ranks={ranks} onOpen={setOpenItem} activeId={openItem?.id} onTop3={pin}
      onAutoBatch={() => setDrawer(true)} onEditBatch={setEditing} batches={batches} onAddTo={addTo} addHint={addHint}
      empty={view.three ? "" : pinTop ? EMPTY[view.when] : view.q || view.group ? "No tasks match this view." : EMPTY[view.when]} />
  );

  // Mac or iPhone isn't known until the browser says so, and the toolbar counts and lists depend on the tasks:
  // render nothing for that moment rather than flash the iPhone layout on a Mac, or draw a toolbar that then shifts.
  if (desktop === null || itemsLoading || projectsLoading || goalsLoading) return <div aria-busy="true" className="min-h-[60dvh]" />;

  // ---- iPhone -------------------------------------------------------------------------------------------
  if (!desktop) {
    const cards: [Saved, string, number, string][] = [
      ["today", "Today", counts.today, "text-primary"], ["three", "Today's top 3", counts.three, "text-primary"],
      ["unbatched", "Unbatched", counts.unbatched, "text-success"], ["all", "All tasks", counts.all, "text-navy"],
    ];
    const flat = [...rest].sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
    return (
      <div className="mx-auto max-w-xl space-y-4 pb-10">
        <header className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold text-navy">Tasks</h1>
          <Segmented label="View" value={tab === "week" ? "week" : "active"} onChange={(v) => chooseTab(v)} options={[["active", "List"], ["week", "Week"]] as const} className="ml-auto" />
          <button type="button" onClick={() => setDrawer(true)} aria-label={`Help me batch (${unbatched.length} unbatched)`}
            className="inline-flex h-9 items-center gap-1 rounded-[var(--radius-control)] border border-[#D4E4F7] bg-primary-soft px-2.5 text-[13px] font-semibold text-primary">
            <Sparkles className="size-3.5" aria-hidden="true" />Batch
            {unbatched.length > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] font-bold text-white">{unbatched.length}</span>}
          </button>
        </header>
        {tab === "week" ? <WeekBoard monday={monday} items={items} areas={areas} onOpen={setOpenItem} ranks={ranks} /> : (<>
          <div role="group" aria-label="Show" className="grid grid-cols-2 gap-2">
            {cards.map(([s, label, n, accent]) => (
              <button key={s} type="button" aria-pressed={savedOf(view) === s} onClick={() => changeView(viewOf(s))}
                className={`flex items-center justify-between rounded-[var(--radius-card)] border px-3 py-2.5 text-left ${savedOf(view) === s ? "border-primary bg-primary-soft/60" : "border-line bg-white"}`}>
                <span className="text-xs font-semibold text-navy">{label}</span>
                <span className={`text-lg font-bold tabular-nums ${accent}`}>{n}</span>
              </button>
            ))}
          </div>
          <DayStrip t={t} view={view} counts={byDay} onPick={(d) => changeView(dayView(d))} />
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">{savedLabel}</h2>
            <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary">
              <Plus className="size-3.5" aria-hidden="true" />Add task
            </button>
          </div>
          {/* Today: the top 3, then everything else due as one flat list with its batch. Other views keep the groups. */}
          {pinTop ? (<>
            <TopThree picks={top} tagOf={tagOf} onOpen={setOpenItem} compact />
            {flat.length > 0 && (<>
              <h2 className="pt-1 text-[11px] font-bold uppercase tracking-wider text-muted">Also today</h2>
              <ItemList items={flat} areas={areas} onOpen={setOpenItem} activeId={openItem?.id} ranks={ranks} onTop3={pin} tagOf={(i) => tagOf(i) ?? { label: "Unbatched", color: "var(--muted)" }} />
            </>)}
          </>) : list}
          {view.when !== "day" && <CompletedTasks key={view.when === "today" ? "today" : "recent"} areas={areas} onOpen={setOpenItem} activeId={openItem?.id} day={view.when === "today" ? t : undefined} />}
        </>)}
        {dialogs}
      </div>
    );
  }

  // ---- Mac ----------------------------------------------------------------------------------------------
  return (
    // An open task's card floats on the right (Mac); the list makes room so it stays readable beside it.
    <div className={`mx-auto max-w-6xl space-y-4 pb-10 ${openItem ? "md:pr-[31rem]" : ""}`}>
      <header className="flex items-end gap-6 border-b border-line">
        <h1 className="pb-2 text-2xl font-semibold text-navy">Tasks</h1>
        <div role="group" aria-label="View" className="flex gap-5 text-sm">
          {([["active", "Active"], ["completed", "Completed"], ["week", "Week"]] as const).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={tab === v} onClick={() => chooseTab(v)}
              className={`-mb-px border-b-2 pb-2.5 ${tab === v ? "border-primary font-semibold text-primary" : "border-transparent font-medium text-muted hover:text-navy"}`}>
              {label}
            </button>
          ))}
        </div>
      </header>

      {tab === "week" ? <WeekBoard monday={monday} items={items} areas={areas} onOpen={setOpenItem} ranks={ranks} />
        : tab === "completed" ? <CompletedTab areas={areas} q={view.q} onQ={(q) => setView({ ...view, q })} onOpen={setOpenItem} activeId={openItem?.id} />
        : (<>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-lg font-bold text-navy">All active tasks</h2>
            <SearchBox value={view.q} onChange={(q) => setView({ ...view, q })} />
            <SortButton sort={sort} onSort={setSort} />
            <FilterButton view={view} onView={changeView} batches={batches} projects={projects.filter((p) => p.status !== "done")} />
            <button type="button" onClick={() => setDrawer(true)} className={`${toolbarButton} border-[#D4E4F7] bg-primary-soft text-primary hover:bg-[#DCEBFA]`}>
              <Sparkles className="size-3.5" aria-hidden="true" />Help me batch
              {unbatched.length > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] font-bold text-white">{unbatched.length}</span>}
            </button>
            <button type="button" onClick={() => setAdding(true)} className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] bg-primary px-3 text-[13px] font-semibold text-white hover:bg-primary-hover">
              <Plus className="size-3.5" aria-hidden="true" />Add task
            </button>
          </div>

          <div aria-live="polite" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[var(--radius-control)] border border-line border-l-4 border-l-primary bg-white px-4 py-2 text-[13px]">
            <SavedViews view={view} onView={changeView} label={savedLabel} />
            <span className="text-muted">You&apos;re viewing {results} filtered {results === 1 ? "result" : "results"}</span>
            {savedOf(view) !== "all" || view.group || view.q ? (
              <button type="button" onClick={() => changeView({ ...DEFAULT_VIEW, when: "all" })} className="font-semibold text-navy hover:underline">Clear filter</button>
            ) : null}
          </div>

          {pinTop && <TopThree picks={top} tagOf={tagOf} onOpen={setOpenItem} />}
          {list}
          <div className="flex justify-end"><NewBatchButton onClick={() => setEditing("new")} /></div>
        </>)}
      {dialogs}
    </div>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  return (
    <label className="flex h-9 w-52 items-center gap-2 rounded-[var(--radius-control)] border border-line bg-white px-2.5 focus-within:border-primary">
      <Search className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Search" aria-label="Search tasks"
        className="w-full bg-white text-[13px] text-navy outline-none placeholder:text-muted" />
      {value && <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="text-muted hover:text-navy"><X className="size-3.5" aria-hidden="true" /></button>}
    </label>
  );
}

function SortButton({ sort, onSort }: { sort: TaskSort; onSort: (s: TaskSort) => void }) {
  const pop = usePopover();
  const label = SORTS.find(([s]) => s === sort)![1];
  return (
    <div ref={pop.ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={pop.open} onClick={() => pop.setOpen(!pop.open)} className={toolbarButton}>
        <ArrowUpDown className="size-3.5 text-muted" aria-hidden="true" />Sort by: <span className="font-semibold text-primary">{sort === "group" ? "Batch" : label}</span>
      </button>
      {pop.open && (
        <div role="menu" aria-label="Sort by" className={`${popoverBox} w-56 p-1`}>
          {SORTS.map(([s, name]) => (
            <button key={s} type="button" role="menuitemradio" aria-checked={sort === s} onClick={() => { onSort(s); pop.setOpen(false); }}
              className="flex min-h-9 w-full items-center gap-2 rounded-[var(--radius-control)] px-2.5 text-left text-[13px] font-medium text-navy hover:bg-surface-muted">
              <Check className={`size-3.5 text-primary ${sort === s ? "" : "invisible"}`} aria-hidden="true" />{name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FilterButton({ view, onView, batches, projects }: { view: TaskView; onView: (v: TaskView) => void; batches: TaskBatch[]; projects: { id: string; title: string }[] }) {
  const pop = usePopover();
  const n = filterCount(view);
  return (
    <div ref={pop.ref} className="relative">
      <button type="button" aria-haspopup="dialog" aria-expanded={pop.open} onClick={() => pop.setOpen(!pop.open)} className={toolbarButton}
        aria-label={n ? `Filter (${n} on)` : "Filter"}>
        <Filter className="size-3.5 text-muted" aria-hidden="true" />Filter
        {n > 0 && <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-white">{n}</span>}
      </button>
      {pop.open && (
        <div role="dialog" aria-label="Filter tasks" className={`${popoverBox} w-72 space-y-3`}>
          <div>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">When</p>
            <div role="group" aria-label="When" className="grid grid-cols-2 gap-1.5">
              {WHENS.map(([w, label]) => (
                <button key={w} type="button" aria-pressed={view.when === w} onClick={() => onView({ ...view, when: w })}
                  className={`h-8 rounded-[var(--radius-control)] border text-xs font-semibold ${view.when === w ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-muted hover:text-navy"}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <button type="button" aria-pressed={view.when === "day" && view.day === addDays(today(), 1)} onClick={() => onView({ ...view, when: "day", day: addDays(today(), 1) })}
                className={`h-8 rounded-[var(--radius-control)] border text-xs font-semibold ${view.when === "day" && view.day === addDays(today(), 1) ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-muted hover:text-navy"}`}>
                Tomorrow
              </button>
              <input type="date" aria-label="Pick a day" value={view.when === "day" ? view.day : ""} min={today()}
                onChange={(e) => e.target.value && onView({ ...view, when: "day", day: e.target.value })}
                className={`h-8 rounded-[var(--radius-control)] border bg-white px-2 text-xs font-semibold text-navy ${view.when === "day" ? "border-primary" : "border-line"}`} />
            </div>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-muted">Batch or project</span>
            <select value={view.group} onChange={(e) => onView({ ...view, group: e.target.value })}
              className="h-9 w-full rounded-[var(--radius-control)] border border-line bg-white px-2 text-[13px] font-medium text-navy">
              <option value="">All batches &amp; projects</option>
              <optgroup label="Batches">
                {batches.map((b) => <option key={b.id} value={`b:${b.id}`}>{b.name}</option>)}
              </optgroup>
              {projects.length > 0 && (
                <optgroup label="Projects">
                  {projects.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.title}</option>)}
                </optgroup>
              )}
              <option value="unbatched">Unbatched</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-[13px] font-medium text-navy">
            <input type="checkbox" checked={view.three} onChange={(e) => onView({ ...view, three: e.target.checked })} className="size-4 accent-[var(--primary)]" />
            Today&apos;s top 3 only
          </label>
        </div>
      )}
    </div>
  );
}

function SavedViews({ view, onView, label }: { view: TaskView; onView: (v: TaskView) => void; label: string }) {
  const pop = usePopover();
  return (
    <div ref={pop.ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={pop.open} onClick={() => pop.setOpen(!pop.open)} className="inline-flex items-center gap-1 font-bold text-navy">
        Ryan&apos;s tasks ({label})<ChevronDown className="size-3.5" aria-hidden="true" />
      </button>
      {pop.open && (
        <div role="menu" aria-label="Saved views" className={`${popoverBox} left-0 right-auto w-48 p-1`}>
          {SAVED.map(([s, name]) => (
            <button key={s} type="button" role="menuitemradio" aria-checked={savedOf(view) === s} onClick={() => { onView(viewOf(s)); pop.setOpen(false); }}
              className="flex min-h-9 w-full items-center gap-2 rounded-[var(--radius-control)] px-2.5 text-left text-[13px] font-medium text-navy hover:bg-surface-muted">
              <Check className={`size-3.5 text-primary ${savedOf(view) === s ? "" : "invisible"}`} aria-hidden="true" />{name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CompletedTab({ areas, q, onQ, onOpen, activeId }: {
  areas: ReturnType<typeof useAreas>["areas"]; q: string; onQ: (q: string) => void; onOpen: (i: Item) => void; activeId?: string | null;
}) {
  const { items, loading } = useCompletedItems(false);
  const shown = items.filter((i) => !q.trim() || i.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-bold text-navy">Completed tasks</h2>
        <SearchBox value={q} onChange={onQ} />
      </div>
      {loading ? <p role="status" className="px-1 text-sm text-muted">Loading completed tasks…</p>
        : <ItemList items={shown} areas={areas} onOpen={onOpen} activeId={activeId} empty="No completed tasks to show." />}
    </>
  );
}

/** iPhone: look past today. Tomorrow and the next days as chips with counts, plus any day from the calendar. */
function DayStrip({ t, view, counts, onPick }: { t: string; view: TaskView; counts: Map<string, number>; onPick: (day: string) => void }) {
  const days = Array.from({ length: 6 }, (_, n) => addDays(t, n + 1));
  const short = (d: string) => (d === days[0] ? "Tomorrow" : new Date(`${d}T12:00`).toLocaleDateString("en-US", { weekday: "short", day: "numeric" }));
  const picked = view.when === "day" ? view.day : "";
  const offStrip = !!picked && !days.includes(picked);
  const chip = (on: boolean) => `inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold ${on ? "border-primary bg-primary-soft text-primary" : "border-line bg-white text-navy"}`;
  return (
    <div role="group" aria-label="Day" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {days.map((d) => (
        <button key={d} type="button" aria-pressed={picked === d} onClick={() => onPick(d)} className={chip(picked === d)}>
          {short(d)}
          {(counts.get(d) ?? 0) > 0 && <span className="text-xs font-bold tabular-nums text-muted">{counts.get(d)}</span>}
        </button>
      ))}
      <label className={`${chip(offStrip)} relative`}>
        <CalendarDays className="size-4" aria-hidden="true" />
        {offStrip ? dayLabel(picked) : "Pick a day"}
        <input type="date" aria-label="Pick a day" min={t} value={picked} onChange={(e) => e.target.value && onPick(e.target.value)}
          className="absolute inset-0 opacity-0" />
      </label>
    </div>
  );
}
