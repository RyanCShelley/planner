"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { RichText } from "@/components/rich-text";
import { completeItem, db, mutate, useAreas, useGoals, useItems, useProjects } from "@/lib/data";
import { Milestones, WeeklyRhythm } from "@/components/goal-progress";
import { EditText } from "@/components/plan-ui";
import { RoleSelect } from "@/components/role-ui";
import { AddProjectAction } from "@/components/add-project-action";
import { BrainDumpPlanner } from "@/components/brain-dump-planner";
import type { Project } from "@/lib/types";
import { useAutosave } from "@/lib/use-autosave";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { areas } = useAreas();
  const { projects, loading } = useProjects();
  const { goals } = useGoals();
  const { items: allItems } = useItems({ open: false });

  const project = projects.find((x) => x.id === id);
  // Every project has exactly one goal (made with the project); it is what the Goal box edits.
  const goal = goals.find((g) => g.project_id === id);

  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("");
  // Which project the title/purpose fields were filled from; until then nothing is shown or saved.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!project) return;
    setTitle(project.title);
    setPurpose(project.purpose ?? "");
    setLoadedId(project.id);
  }, [project?.id]);

  const paceOwner = goal && {
    goalId: goal.id,
    noun: "project" as const,
    // The goal follows the project's dates; a project without a start date is paced from its creation.
    start: project?.start_date ?? goal.start_date,
    target: project?.finish_date ?? null,
    weeklyTarget: goal.weekly_target,
  };

  // Purpose and title save as you type, and when you leave the page; there is no Save button to forget.
  const purposeSave = useAutosave(purpose, project && loadedId === project.id ? (project.purpose ?? "") : undefined, async (v) => {
    if (await mutate(db().from("projects").update({ purpose: v }).eq("id", id))) {
      if (goal) await mutate(db().from("goals").update({ purpose: plainText(v) }).eq("id", goal.id));
    } else throw new Error("not saved");
  });
  const titleSave = useAutosave(title, project && loadedId === project.id ? project.title : undefined, async (v) => {
    if (!v.trim() || v.trim() === project?.title) return;
    if (!(await mutate(db().from("projects").update({ title: v.trim() }).eq("id", id)))) throw new Error("not saved");
  });

  const projectItems = useMemo(() => allItems.filter((i) => i.project_id === id), [allItems, id]);
  const doneCount = projectItems.filter((i) => i.done_at).length;
  const totalCount = projectItems.length;
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  const loadByDate = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of allItems) {
      if (!item.done_at && item.due_date) {
        map[item.due_date] = (map[item.due_date] ?? 0) + 1;
      }
    }
    return map;
  }, [allItems]);

  if (!project) {
    return loading ? null : (
      <p className="text-sm text-[var(--muted)]">
        Project not found.{" "}
        <Link href="/projects" className="underline">
          All projects
        </Link>
      </p>
    );
  }

  function saved() {
    setSavedMsg("Saved");
    setTimeout(() => setSavedMsg(null), 1600);
  }
  async function update(patch: Partial<Project>) {
    if (await mutate(db().from("projects").update(patch).eq("id", id))) saved();
  }
  async function updateGoal(patch: { goal?: string; purpose?: string | null; role_id?: string | null }) {
    if (goal && (await mutate(db().from("goals").update(patch).eq("id", goal.id)))) saved();
  }
  async function remove() {
    if (await mutate(db().from("projects").delete().eq("id", id))) router.push("/projects");
  }

  // Open project actions grouped by chunk; ones without a chunk go last under "Other".
  const actionGroups = (() => {
    const groups = new Map<string, typeof projectItems>();
    for (const item of projectItems) {
      const key = item.chunk ?? "";
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : 0));
  })();

  return (
    <div className="mx-auto max-w-[880px] space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/projects" className="text-xs font-medium text-[var(--muted)] hover:text-[var(--navy)]">
          ← All Projects
        </Link>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {savedMsg && <span className="font-medium text-[var(--primary)]">✓ {savedMsg}</span>}
          <select
            value={project.area_id}
            onChange={(e) => update({ area_id: e.target.value })}
            className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-[var(--navy)] outline-none"
          >
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={project.start_date ?? ""}
            onChange={(e) => update({ start_date: e.target.value || null })}
            className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-[var(--navy)] outline-none"
          />
          <span className="text-[var(--muted)]">→</span>
          <input
            type="date"
            value={project.finish_date ?? ""}
            onChange={(e) => update({ finish_date: e.target.value || null })}
            className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-[var(--navy)] outline-none"
          />
          <select
            value={project.status}
            onChange={(e) => update({ status: e.target.value as Project["status"] })}
            className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 capitalize text-[var(--navy)] outline-none"
          >
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="done">Done</option>
          </select>
        </div>
      </div>

      {/* Project Title */}
      <input
        aria-label="Project title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => void titleSave.flush()}
        className="w-full bg-transparent text-[28px] font-semibold tracking-tight text-[var(--navy)] outline-none"
      />

      {/* 2-Column Multimodal Purpose & Goal Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--line)] bg-white p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Purpose</span>
            <span aria-live="polite" className="text-[11px] text-[var(--muted)]">
              {purposeSave.state === "saving" ? "Saving…" : purposeSave.state === "saved" ? "✓ Saved" : "Saves as you type"}
            </span>
          </div>
          {loadedId === project.id && <RichText
            key={`${project.id}-purpose`}
            value={purpose}
            onChange={setPurpose}
            label="Purpose"
            placeholder="Why does this project matter?"
          />}
        </div>

        <section aria-labelledby="project-goal" className="rounded-xl border border-[var(--line)] bg-white p-4">
          <h2 id="project-goal" className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Goal</h2>
          {goal && (
            <EditText
              key={goal.id}
              value={goal.goal}
              onSave={(v) => v.trim() && v.trim() !== goal.goal && void updateGoal({ goal: v.trim() })}
              label="Project goal"
              placeholder="What is the finite outcome?"
              wrap
              className="w-full bg-transparent text-[15px] font-medium leading-6 text-[var(--navy)] outline-none"
            />
          )}
          {goal && (
            <RoleSelect areaId={project.area_id} value={goal.role_id} onChange={(role_id) => void updateGoal({ role_id })}
              className="mt-2 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-xs text-[var(--navy)] outline-none" />
          )}
          <p className="mt-2 text-xs text-[var(--muted)]">Tasks in this project count toward this goal{goal?.role_id ? " and start with its role" : ""}.</p>
        </section>
      </div>

      {/* Goal Progress card */}
      <div className="rounded-xl border border-[var(--line)] bg-white p-5">
        <div className="mb-2.5 flex items-center justify-between text-sm">
          <span className="font-semibold text-[var(--navy)]">Goal Progress</span>
          <span className="font-semibold text-[var(--primary)]">
            {doneCount} of {totalCount} actions done ({pct}%)
          </span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--primary-soft)]">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${pct}%`,
              background: "var(--primary)",
            }}
          />
        </div>
      </div>

      <div className="space-y-6 rounded-xl border border-[var(--line)] bg-white p-5">
        {paceOwner && <Milestones owner={paceOwner} />}
        {paceOwner && <WeeklyRhythm owner={paceOwner} />}
      </div>

      {/* Deliberate 3-Step Planning Stepper */}
      <BrainDumpPlanner
        project={project}
        loadByDate={loadByDate}
        onScheduled={() => {
          setSavedMsg("Scheduled");
          setTimeout(() => setSavedMsg(null), 2000);
        }}
      />

      {/* Active & Completed Project Actions */}
      <section className="rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-[var(--navy)]">Project Actions ({totalCount})</h2>
        {projectItems.length === 0 ? (
          <p className="text-xs text-[var(--muted)]">No actions yet. Add one below, or use the Brain Dump above for a batch.</p>
        ) : (
          <div className="space-y-4">
            {actionGroups.map(([chunk, groupItems]) => (
              <div key={chunk || "other"}>
                {(chunk || actionGroups.length > 1) && (
                  <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">{chunk || "Other"}</h3>
                )}
                <div className="divide-y divide-[var(--line)]">
                  {groupItems.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={!!item.done_at}
                        onChange={() => !item.done_at && completeItem(item.id)}
                        aria-label={`Mark ${item.title} complete`}
                        className="size-4 cursor-pointer accent-[var(--primary)]"
                      />
                      <span className={`flex-1 text-sm ${item.done_at ? "text-[var(--muted)] line-through" : "text-[var(--text)]"}`}>
                        {item.title}
                      </span>
                      {item.due_date && (
                        <span className="rounded-md bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] text-[var(--muted)]">{item.due_date}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <AddProjectAction project={project} />
      </section>

      <div className="border-t border-[var(--line)] pt-4 text-xs">
        {!deleting ? (
          <button onClick={() => setDeleting(true)} className="text-[var(--muted)] hover:text-[var(--danger)]">
            Delete project…
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button onClick={remove} className="rounded-lg bg-[var(--danger)] px-3 py-1.5 font-medium text-white">
              Confirm Delete
            </button>
            <button onClick={() => setDeleting(false)} className="rounded-lg border border-[var(--line)] px-3 py-1.5">
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function plainText(html: string) {
  const text = new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";
  return text.replace(/\s+/g, " ").trim() || null;
}
