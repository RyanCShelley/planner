"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { ItemList } from "./item-row";
import { useAreaRoles, useGoals, useProjects } from "@/lib/data";
import { AreaIcon } from "@/lib/icons";
import { FILTERS, filterCounts, groupTasks, inFilter, isListed, type TaskFilter } from "@/lib/tasks-view";
import type { Area, Item } from "@/lib/types";

const select = "h-9 rounded-full border border-line bg-white px-3 text-[13px] font-medium text-navy";

/** Teamwork-style date chips (Today, Tomorrow, This week…) with counts, plus area and role filters. */
export function TaskFilterBar({ items, filter, onChange, today, monday, areaId, roleId, onArea, onRole, areas }: {
  items: Item[]; filter: TaskFilter; onChange: (f: TaskFilter) => void; today: string; monday: string;
  areaId: string; roleId: string; onArea: (id: string) => void; onRole: (id: string) => void; areas: Area[];
}) {
  const { roles } = useAreaRoles();
  const counts = filterCounts(items.filter(isListed), today, monday);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Show" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
        {FILTERS.map(([f, name]) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => onChange(f)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
              filter === f ? "border-navy bg-navy text-white" : f === "overdue" && counts.overdue ? "border-line bg-white text-danger hover:bg-surface-muted" : "border-line bg-white text-muted hover:bg-surface-muted hover:text-navy"
            }`}>
            {name}<span className={`text-xs font-medium ${filter === f ? "text-white/70" : "opacity-70"}`}>{counts[f]}</span>
          </button>
        ))}
      </div>
      <div className="flex gap-2">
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
    </div>
  );
}

export function shownTasks(items: Item[], filter: TaskFilter, today: string, monday: string, areaId: string, roleId: string) {
  return items.filter(isListed)
    .filter((i) => !areaId || i.area_id === areaId)
    .filter((i) => !roleId || i.role_id === roleId)
    .filter((i) => inFilter(i, filter, today, monday));
}

/** Every open task in a filter, grouped by project and then part (Teamwork-style); groups fold away. */
export function TaskGroups({ items, ranks, areas, onOpen, activeId, empty }: {
  items: Item[]; ranks?: Map<string, number>; areas: Area[]; onOpen: (item: Item) => void; activeId?: string | null; empty: string;
}) {
  const { projects } = useProjects();
  const { goals } = useGoals();
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const groups = groupTasks(items, projects, goals);
  if (!groups.length) return <p className="px-1 text-sm text-muted">{empty}</p>;
  return (
    <div className="space-y-4">
      {groups.map((g) => {
        const area = g.project ? areas.find((a) => a.id === g.project!.area_id) : undefined;
        const name = g.project?.title ?? "Not in a project";
        const open = !folded.has(g.key);
        return (
          <section key={g.key} aria-label={name}>
            <h2 className="flex items-center gap-2 border-b border-line pb-1.5">
              <button type="button" aria-expanded={open} aria-label={`${open ? "Fold" : "Unfold"} ${name}`}
                onClick={() => setFolded((s) => { const n = new Set(s); if (open) n.add(g.key); else n.delete(g.key); return n; })}
                className="grid size-7 place-items-center rounded text-muted hover:bg-surface-muted hover:text-navy">
                {open ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
              </button>
              {area ? <AreaIcon icon={area.icon} color={area.color} className="size-4" /> : <span className="size-2 rounded-full bg-muted" aria-hidden="true" />}
              {g.project ? <a href={`/projects/${g.project.id}`} className="text-[15px] font-bold text-navy hover:underline">{name}</a>
                : <span className="text-[15px] font-bold text-navy">{name}</span>}
              {area && <span className="text-[13px] text-muted">{area.name}</span>}
              <span className="ml-auto text-xs text-muted">{g.count}</span>
            </h2>
            {open && g.parts.map((part) => (
              <div key={part.name || "-"} className="pl-2 md:pl-7">
                {part.label && <h3 className="px-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-muted">{part.label}</h3>}
                <ItemList items={part.items} areas={areas} onOpen={onOpen} activeId={activeId} ranks={ranks} inGroup={!!g.project} />
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
