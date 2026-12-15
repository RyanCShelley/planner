"use client";

import { ItemList } from "./item-row";
import { useAreaRoles, useGoals, useProjects } from "@/lib/data";
import { AreaIcon } from "@/lib/icons";
import { FILTERS, filterCounts, groupTasks, inFilter, isListed, type TaskFilter } from "@/lib/tasks-view";
import type { Area, Item } from "@/lib/types";
import { Segmented } from "./ui/segmented";

const select = "h-9 rounded-[var(--radius-control)] border border-line bg-white px-2 text-[13px] text-navy";

/** The Teamwork-style filter strip on Today: Today (the usual page) or This week, Next 7 days, Overdue, All. */
export function TaskFilterBar({ items, filter, onChange, today, monday, areaId, roleId, onArea, onRole, areas }: {
  items: Item[]; filter: TaskFilter; onChange: (f: TaskFilter) => void; today: string; monday: string;
  areaId: string; roleId: string; onArea: (id: string) => void; onRole: (id: string) => void; areas: Area[];
}) {
  const { roles } = useAreaRoles();
  const counts = filterCounts(items.filter(isListed), today, monday);
  return (
    <div className="space-y-2">
      <div className="-mx-1 overflow-x-auto px-1 [&_button]:whitespace-nowrap">
        <Segmented label="Show" value={filter} onChange={onChange}
          options={FILTERS.map(([f, name]) => [f, f === "today" ? name : `${name} ${counts[f]}`] as const)} />
      </div>
      {filter !== "today" && (
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="tasks-area">Filter by area</label>
          <select id="tasks-area" value={areaId} onChange={(e) => { onArea(e.target.value); onRole(""); }} className={select}>
            <option value="">All areas</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <label className="sr-only" htmlFor="tasks-role">Filter by role</label>
          <select id="tasks-role" value={roleId} onChange={(e) => onRole(e.target.value)} className={select}>
            <option value="">All roles</option>
            {roles.filter((r) => !areaId || r.area_id === areaId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}

/** Every open task in a filter, grouped by project and then part (Teamwork-style). */
export function TaskGroups({ items, filter, today, monday, areaId, roleId, areas, onOpen, activeId }: {
  items: Item[]; filter: Exclude<TaskFilter, "today">; today: string; monday: string; areaId: string; roleId: string;
  areas: Area[]; onOpen: (item: Item) => void; activeId?: string | null;
}) {
  const { projects } = useProjects();
  const { goals } = useGoals();
  const shown = items.filter(isListed)
    .filter((i) => !areaId || i.area_id === areaId)
    .filter((i) => !roleId || i.role_id === roleId)
    .filter((i) => inFilter(i, filter, today, monday));
  const groups = groupTasks(shown, projects, goals);
  if (!groups.length) return <p className="text-sm text-muted">{filter === "overdue" ? "Nothing overdue." : "No tasks here."}</p>;
  return (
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
                <ItemList items={part.items} areas={areas} onOpen={onOpen} activeId={activeId} />
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
