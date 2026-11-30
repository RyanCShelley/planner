"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { ArrowRight, CalendarClock, Plus, Target } from "lucide-react";
import { db, showError, useAreas, useGoals, useItems, useProjects } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { AreaIcon } from "@/lib/icons";
import { fmtDate } from "@/components/plan-ui";
import { buttonClass } from "@/components/ui/button";
import { Chip } from "@/components/ui/card";
import type { Area, Item, Project } from "@/lib/types";

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export default function ProjectsPage() {
  const router = useRouter();
  const { areas } = useAreas();
  const { projects } = useProjects();
  const { goals } = useGoals();
  const { items } = useItems({ open: false });

  async function newProject(area_id: string) {
    const { data, error } = await db()
      .from("projects")
      .insert({ area_id, title: "New project", start_date: today(), finish_date: addDays(today(), 90) })
      .select("id")
      .single();
    if (error) return showError(error.message);
    router.push(`/projects/${data.id}?new=1`);
  }

  // A project's actions: items filed to it directly or through one of its goals.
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
  const active = (a: Area) => projects.filter((p) => p.area_id === a.id && p.status !== "done");
  const withProjects = sorted.filter((a) => active(a).length > 0);
  const empty = sorted.filter((a) => active(a).length === 0);
  const total = projects.filter((p) => p.status !== "done").length;

  return (
    <div className="max-w-5xl space-y-8">
      <header>
        <h1 className="text-2xl font-semibold leading-8 text-navy">Projects</h1>
        <p className="text-[13px] text-muted">{total ? `${total} active across ${withProjects.length} ${withProjects.length === 1 ? "area" : "areas"}` : "Group goals and actions toward a finish line."}</p>
      </header>

      {withProjects.map((a) => (
        <section key={a.id} aria-label={a.name} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-navy">
              <AreaIcon icon={a.icon} color={a.color} className="size-[18px]" />
              <Link href={`/areas/${a.id}`} className="hover:underline">{a.name}</Link>
              <span className="text-xs font-medium text-muted">{active(a).length}</span>
            </h2>
            <button type="button" onClick={() => newProject(a.id)} aria-label={`New project in ${a.name}`} className={buttonClass("ghost", "sm", "text-primary hover:text-primary-hover")}>
              <Plus className="size-4" aria-hidden="true" />New project
            </button>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {active(a).map((p) => (
              <li key={p.id}><ProjectCard project={p} area={a} items={byProject.get(p.id) ?? []} goalCount={goals.filter((g) => g.project_id === p.id).length} /></li>
            ))}
          </ul>
        </section>
      ))}

      {empty.length > 0 && (
        <section aria-label="Start a project" className="rounded-[var(--radius-card)] border border-dashed border-line-strong p-4">
          <p className="mb-3 text-sm text-muted">{withProjects.length ? "No projects yet in these areas." : "Start your first project in an area."}</p>
          <div className="flex flex-wrap gap-2">
            {empty.map((a) => (
              <button key={a.id} type="button" onClick={() => newProject(a.id)} aria-label={`New project in ${a.name}`}
                className={buttonClass("secondary", "sm")}>
                <AreaIcon icon={a.icon} color={a.color} className="size-4" />
                {a.name}
                <Plus className="size-3.5 text-muted" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ProjectCard({ project: p, area, items, goalCount }: { project: Project; area: Area; items: Item[]; goalCount: number }) {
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
          <h3 className="break-words text-[15px] font-semibold leading-6 text-navy">{p.title}</h3>
          {p.purpose && <p className="line-clamp-2 text-[13px] leading-5 text-muted">{p.purpose}</p>}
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
        <span className="inline-flex items-center gap-1"><Target className="size-3.5" aria-hidden="true" />{goalCount} {goalCount === 1 ? "goal" : "goals"}</span>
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
