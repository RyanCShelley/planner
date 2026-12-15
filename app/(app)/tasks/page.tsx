"use client";

import { useEffect, useMemo, useState } from "react";
import { ItemList } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { Segmented } from "@/components/ui/segmented";
import { useAreaRoles, useAreas, useGoals, useItems, useProjects } from "@/lib/data";
import { today as todayISO, weekStart } from "@/lib/dates";
import { AreaIcon } from "@/lib/icons";
import { FILTERS, filterCounts, groupTasks, inFilter, isListed, type TaskFilter } from "@/lib/tasks-view";
import type { Item } from "@/lib/types";

const KEY = "helm:tasks:filter";
const select = "h-9 rounded-[var(--radius-control)] border border-line bg-white px-2 text-[13px] text-navy";

/** Every open task, Teamwork-style: filter by when it's due, grouped by project and then part. */
export default function TasksPage() {
  const t = todayISO();
  const monday = weekStart(t);
  const { areas } = useAreas();
  const { roles } = useAreaRoles();
  const { projects } = useProjects();
  const { goals } = useGoals();
  const { items, loading } = useItems();
  const [filter, setFilter] = useState<TaskFilter>("week");
  const [areaId, setAreaId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [open, setOpen] = useState<Item | null>(null);
  useEffect(() => {
    const saved = localStorage.getItem(KEY) as TaskFilter | null;
    if (saved && FILTERS.some(([f]) => f === saved)) setFilter(saved);
  }, []);
  const choose = (f: TaskFilter) => { setFilter(f); localStorage.setItem(KEY, f); };

  const listed = useMemo(() => items.filter(isListed)
    .filter((i) => !areaId || i.area_id === areaId)
    .filter((i) => !roleId || i.role_id === roleId), [items, areaId, roleId]);
  const counts = filterCounts(listed, t, monday);
  const shown = listed.filter((i) => inFilter(i, filter, t, monday));
  const groups = groupTasks(shown, projects, goals);
  const areaRoles = roles.filter((r) => !areaId || r.area_id === areaId);
  const overdue = counts.overdue;

  return (
    <div className={`max-w-5xl space-y-4 ${open ? "md:pr-[31rem] lg:max-w-none" : ""}`}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold leading-8 text-navy">Tasks</h1>
          <p className="text-[13px] text-muted">{counts.all} open · {counts.week} this week{overdue ? ` · ${overdue} overdue` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="tasks-area">Filter by area</label>
          <select id="tasks-area" value={areaId} onChange={(e) => { setAreaId(e.target.value); setRoleId(""); }} className={select}>
            <option value="">All areas</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <label className="sr-only" htmlFor="tasks-role">Filter by role</label>
          <select id="tasks-role" value={roleId} onChange={(e) => setRoleId(e.target.value)} className={select}>
            <option value="">All roles</option>
            {areaRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>
      </header>
      <div className="-mx-1 overflow-x-auto px-1 [&_button]:whitespace-nowrap">
        <Segmented label="Show" value={filter} onChange={choose}
          options={FILTERS.map(([f, name]) => [f, `${name} ${counts[f]}`] as const)} />
      </div>

      {loading ? <p className="text-sm text-muted">Loading…</p> : !groups.length ? (
        <p className="rounded-2xl border border-dashed border-line-strong p-6 text-sm text-muted">
          {filter === "overdue" ? "Nothing overdue." : filter === "today" ? "Nothing due today." : "No tasks here."}
        </p>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => {
            const area = g.project ? areas.find((a) => a.id === g.project!.area_id) : undefined;
            const name = g.project?.title ?? "Not in a project";
            return (
              <section key={g.key} aria-label={name} className="space-y-1.5">
                <h2 className="flex items-center gap-2 px-1">
                  {area ? <AreaIcon icon={area.icon} color={area.color} className="size-4" /> : <span className="size-2 rounded-full bg-muted" aria-hidden="true" />}
                  <span className="text-[15px] font-semibold text-navy">{name}</span>
                  {area && <span className="text-xs text-muted">{area.name}</span>}
                  <span className="ml-auto text-xs text-muted">{g.count}</span>
                </h2>
                {g.parts.map((part) => (
                  <div key={part.name || "-"} className="space-y-1">
                    {part.label && <h3 className="px-1 pt-1 text-[11px] font-bold uppercase tracking-wider text-muted">{part.label}</h3>}
                    <ItemList items={part.items} areas={areas} onOpen={setOpen} activeId={open?.id} />
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      )}
      <ItemSheet item={open} areas={areas} onClose={() => setOpen(null)} />
    </div>
  );
}
