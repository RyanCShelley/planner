"use client";

// Tasks (Ryan, 2026-12-15): task management only, like his Teamwork tasks view. Every open task grouped by
// project, then part, filtered by when it's due. No calendar. Starting and ending the day live on Helm (/helm).

import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { CompletedTasks } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { Segmented } from "@/components/ui/segmented";
import { WeekBoard } from "@/components/week-board";
import { shownTasks, TaskFilterBar, TaskGroups } from "@/components/task-groups";
import { useAreas, useDayPicks, useItems } from "@/lib/data";
import { addTasks } from "@/lib/auto-area";
import { addDays, today, weekStart } from "@/lib/dates";
import { inWeek } from "@/lib/when";
import { FILTERS, type TaskFilter } from "@/lib/tasks-view";
import type { Item } from "@/lib/types";

const EMPTY: Record<TaskFilter, string> = {
  today: "Nothing due today. Pick something from Tomorrow or No date.",
  tomorrow: "Nothing due tomorrow.",
  week: "Nothing due this week.",
  next7: "Nothing due in the next 7 days.",
  overdue: "Nothing overdue.",
  nodate: "Every task has a day.",
  all: "No open tasks.",
};

/** What a task added from the quick-add row gets, so it shows in the filter you're looking at. */
function quickWhen(f: TaskFilter, t: string): Partial<Item> {
  if (f === "today" || f === "overdue") return { due_date: t };
  if (f === "tomorrow") return { due_date: addDays(t, 1) };
  if (f === "week" || f === "next7") return inWeek(weekStart(t));
  return {};
}

export default function TasksPage() {
  const t = today();
  const monday = weekStart(t);
  const [view, setView] = useState<"list" | "week">("list");
  const [show, setShow] = useState<TaskFilter>("today");
  const [areaId, setAreaId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [quickText, setQuickText] = useState("");
  const [openItem, setOpenItem] = useState<Item | null>(null);

  // Helm's counts link here with ?show=overdue etc.; the last choice is remembered for the session.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("close") === "1") { window.location.replace("/helm?close=1"); return; }
    const asked = (params.get("show") ?? window.sessionStorage.getItem("helm:tasks:show")) as TaskFilter | null;
    if (asked && FILTERS.some(([f]) => f === asked)) { setShow(asked); window.sessionStorage.setItem("helm:tasks:show", asked); }
    const v = params.get("view") ?? window.sessionStorage.getItem("helm:tasks:view");
    if (v === "week" || v === "list") setView(v);
    if (params.has("show") || params.has("view")) window.history.replaceState(null, "", "/actions");
  }, []);
  const choose = (f: TaskFilter) => { setShow(f); window.sessionStorage.setItem("helm:tasks:show", f); };
  const chooseView = (v: "list" | "week") => { setView(v); window.sessionStorage.setItem("helm:tasks:view", v); };

  const { areas } = useAreas();
  const { items } = useItems();
  const picks = useDayPicks(t);
  const ranks = useMemo(() => new Map(picks.filter((p) => !p.done_at).map((p, i) => [p.id, p.pick_rank ?? i + 1])), [picks]);
  const shown = useMemo(() => shownTasks(items, show, t, monday, areaId, roleId), [items, show, t, monday, areaId, roleId]);
  const label = FILTERS.find(([f]) => f === show)![1];
  const late = shown.filter((i) => i.due_date && i.due_date < t).length;
  const filtered = show !== "today" || areaId || roleId;
  const quickLabel = show === "nodate" || show === "all" ? "Add a task" : show === "overdue" ? "Add a task for today" : `Add a task for ${label.toLowerCase()}`;

  async function addQuick(e: React.FormEvent) {
    e.preventDefault();
    const title = quickText.trim();
    if (title && (await addTasks({ title, ...quickWhen(show, t) }))) setQuickText("");
  }

  return (
    // An open task's card floats on the right (Mac); the list makes room so it stays readable beside it.
    <div className={`mx-auto max-w-6xl space-y-4 pb-10 ${openItem ? "md:pr-[31rem]" : ""}`}>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-navy">Tasks</h1>
        <Segmented label="View" value={view} onChange={chooseView} options={[["list", "List"], ["week", "Week"]] as const} className="ml-auto" />
      </header>

      {view === "week" ? (
        <WeekBoard monday={monday} items={items} areas={areas} onOpen={setOpenItem} ranks={ranks} />
      ) : (<>
        <TaskFilterBar items={items} filter={show} onChange={choose} today={t} monday={monday} areas={areas}
          areaId={areaId} roleId={roleId} onArea={setAreaId} onRole={setRoleId} />

        <div aria-live="polite" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line border-l-4 border-l-primary bg-white px-4 py-2.5 text-[13px]">
          <b className="text-navy">{label}</b>
          <span className="text-muted">
            You&apos;re viewing {shown.length} {shown.length === 1 ? "task" : "tasks"}
            {show === "today" && late > 0 ? ` (${shown.length - late} due today, ${late} overdue)` : ""}
          </span>
          {filtered && <button type="button" onClick={() => { choose("today"); setAreaId(""); setRoleId(""); }}
            className="ml-auto rounded-full border border-line px-3 py-1 text-xs font-semibold text-navy hover:bg-surface-muted">Clear filter</button>}
        </div>

        <form onSubmit={addQuick}
          className="flex h-11 items-center gap-2.5 rounded-[var(--radius-control)] border border-line bg-white px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
          <Plus className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <input value={quickText} onChange={(e) => setQuickText(e.target.value)} aria-label={quickLabel} placeholder={quickLabel}
            className="w-full bg-transparent text-base text-navy outline-none placeholder:text-muted md:text-sm" />
        </form>

        <TaskGroups items={shown} ranks={ranks} areas={areas} onOpen={setOpenItem} activeId={openItem?.id} empty={EMPTY[show]} />
        <CompletedTasks key={show === "today" ? "today" : "recent"} areas={areas} onOpen={setOpenItem} activeId={openItem?.id} day={show === "today" ? t : undefined} />
      </>)}

      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
    </div>
  );
}
