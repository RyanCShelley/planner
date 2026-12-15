"use client";

import { stripHtml } from "@/lib/text";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarClock, Plus, Target } from "lucide-react";
import { db, showError, useAreas, useGoals, useItems, useProjects } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { AreaIcon } from "@/lib/icons";
import { fmtDate } from "@/components/plan-ui";
import { buttonClass } from "@/components/ui/button";
import { Chip } from "@/components/ui/card";
import type { Area, Goal, Item, Project } from "@/lib/types";
import { RolesView } from "@/components/roles-view";

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export default function ProjectsPage() {
  const router = useRouter();
  const { areas } = useAreas();
  const { projects } = useProjects();
  const { goals } = useGoals();
  const { items } = useItems({ open: false });
  // Projects | Roles tabs; ?tab=roles opens Roles (a role page's breadcrumb links there).
  const [tab, setTab] = useState<"projects" | "roles">("projects");
  useEffect(() => { if (new URLSearchParams(window.location.search).get("tab") === "roles") setTab("roles"); }, []);
  const pick = (t: "projects" | "roles") => {
    setTab(t);
    window.history.replaceState(null, "", t === "roles" ? "/projects?tab=roles" : "/projects");
  };

  async function newProject(area_id: string) {
    const { data, error } = await db()
      .from("projects")
      .insert({ area_id, title: "New project", start_date: today(), finish_date: addDays(today(), 90) })
      .select("id")
      .single();
    if (error) return showError(error.message);
    router.push(`/projects/${data.id}?new=1`);
  }

  // A project's actions: items filed to it directly or through its goal.
  const byProject = useMemo(() => {
    const goalProject = new Map(goals.filter((g) => g.project_id).map((g) => [g.id, g.project_id!]));
    const map = new Map<string, Item[]>();
    for (const item of items) {
      const pid = item.project_id ?? (item.goal_id ? goalProject.get(item.goal_id) : undefined);
      if (!pid) continue;
      map.set(pid, [...(map.get(pid) ?? []), item]);
    }
    return map;
  }, [items, goals]);

  const sorted = [...areas].sort((a, b) => a.sort - b.sort);
  const areaById = new Map(sorted.map((a) => [a.id, a]));
  const areaRank = new Map(sorted.map((a, i) => [a.id, i]));
  const activeProjects = projects
    .filter((p) => p.status !== "done" && areaById.has(p.area_id))
    .sort((x, y) => (areaRank.get(x.area_id)! - areaRank.get(y.area_id)!) || (x.finish_date ?? "9999").localeCompare(y.finish_date ?? "9999"));
  const areaCount = new Set(activeProjects.map((p) => p.area_id)).size;

  return (
    <div className="max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold leading-8 text-navy">Projects</h1>
          <p className="text-[13px] text-muted">{activeProjects.length ? `${activeProjects.length} active across ${areaCount} ${areaCount === 1 ? "area" : "areas"}` : "Group goals and actions toward a finish line."}</p>
        </div>
        {tab === "projects" && <div role="group" aria-label="New project" className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted">New project in</span>
          {sorted.map((a) => (
            <button key={a.id} type="button" onClick={() => newProject(a.id)} aria-label={`New project in ${a.name}`}
              className={buttonClass("secondary", "sm")}>
              <AreaIcon icon={a.icon} color={a.color} className="size-4" />
              {a.name}
            </button>
          ))}
        </div>}
      </header>
      <div role="tablist" aria-label="Projects or roles" className="-mt-2 flex gap-5 border-b border-line">
        {(["projects", "roles"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => pick(t)}
            className={`-mb-px border-b-2 py-2 text-sm font-semibold ${tab === t ? "border-primary text-navy" : "border-transparent text-muted hover:text-navy"}`}>
            {t === "projects" ? "Projects" : "Roles"}
          </button>
        ))}
      </div>

      {tab === "roles" ? <RolesView /> : activeProjects.length ? (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {activeProjects.map((p) => (
            <li key={p.id} className="min-w-0"><ProjectCard project={p} area={areaById.get(p.area_id)!} items={byProject.get(p.id) ?? []} goal={goals.find((g) => g.project_id === p.id)} /></li>
          ))}
        </ul>
      ) : (
        <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong p-6 text-sm text-muted">No active projects. Pick an area above to start one.</p>
      )}
    </div>
  );
}

function ProjectCard({ project: p, area, items, goal }: { project: Project; area: Area; items: Item[]; goal?: Goal }) {
  const t = today();
  const done = items.filter((i) => i.done_at).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  const next = items
    .filter((i) => !i.done_at)
    .sort((x, y) => Number(y.must) - Number(x.must) || (x.due_date ?? "9999").localeCompare(y.due_date ?? "9999"))[0];
  const left = p.finish_date ? daysBetween(t, p.finish_date) : null;

  return (
    <Link href={`/projects/${p.id}`}
      className="group flex h-full flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4 transition-colors hover:border-line-strong"
      style={{ boxShadow: `inset 3px 0 0 var(--area-${area.color})` }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted">
            <AreaIcon icon={area.icon} color={area.color} className="size-3.5" />{area.name}
          </p>
          <h3 className="break-words text-[15px] font-semibold leading-6 text-navy">{p.title}</h3>
          {p.purpose && stripHtml(p.purpose) && <p className="line-clamp-2 text-[13px] leading-5 text-muted">{stripHtml(p.purpose)}</p>}
        </div>
        {p.status === "paused" && <Chip>Paused</Chip>}
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-xs text-muted">
          <span>{items.length ? `${done} of ${items.length} actions done` : "No actions yet"}</span>
          {items.length > 0 && <span className="font-medium text-navy">{pct}%</span>}
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted" role="progressbar" aria-label={`${p.title} progress`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-teal" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="flex min-h-9 items-center gap-2 rounded-[var(--radius-control)] bg-surface-muted px-3 py-2 text-[13px]">
        <ArrowRight className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span className="shrink-0 text-muted">Next:</span>
        <span className="truncate font-medium text-navy">{next ? next.title : "Add the next action"}</span>
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        {goal && goal.goal !== p.title && (
          <span className="inline-flex min-w-0 items-center gap-1"><Target className="size-3.5 shrink-0" aria-hidden="true" /><span className="sr-only">Goal: </span><span className="truncate">{goal.goal}</span></span>
        )}
        {p.finish_date && (
          <span className={`inline-flex items-center gap-1 ${left !== null && left < 0 ? "font-medium text-danger" : ""}`}>
            <CalendarClock className="size-3.5" aria-hidden="true" />
            {fmtDate(p.finish_date)}{left !== null && (left < 0 ? ` · ${-left} days over` : ` · ${left} days left`)}
          </span>
        )}
      </div>
    </Link>
  );
}
