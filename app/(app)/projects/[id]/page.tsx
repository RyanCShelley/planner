"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { RichText } from "@/components/rich-text";
import { db, mutate, useAreas, useGoals, useItems, useMilestones, useProjects } from "@/lib/data";
import { Milestones, WeeklyRhythm } from "@/components/goal-progress";
import { EditText } from "@/components/plan-ui";
import { RoleSelect } from "@/components/role-ui";
import { AddProjectAction } from "@/components/add-project-action";
import { BrainDumpPlanner } from "@/components/brain-dump-planner";
import { ProjectActionGroups } from "@/components/project-actions";
import { CoachShareDialog } from "@/components/coach-share";
import { ArrowDownUp, PencilLine } from "lucide-react";
import type { Project } from "@/lib/types";
import { useAutosave } from "@/lib/use-autosave";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { areas } = useAreas();
  const { projects, loading } = useProjects();
  const { goals } = useGoals();
  const { items: allItems, loading: itemsLoading } = useItems({ open: false });

  const project = projects.find((x) => x.id === id);
  // Every project has exactly one goal (made with the project); it is what the Goal box edits.
  const goal = goals.find((g) => g.project_id === id);
  const { milestones: allMilestones } = useMilestones(goal?.id);
  const milestones = useMemo(() => allMilestones.filter((m) => m.goal_id === goal?.id), [allMilestones, goal?.id]);

  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("");
  // Which project the title/purpose fields were filled from; until then nothing is shown or saved.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  // The brain dump opens on its own for a project with no actions yet; otherwise it waits behind its button.
  const [capturing, setCapturing] = useState<boolean | null>(null);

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
  const openCount = projectItems.filter((i) => !i.done_at && !i.maybe).length;
  const showCapture = !!capturing;
  // Decide once, when the actions first load, so saving a brain dump doesn't fold the planner away.
  useEffect(() => {
    if (capturing === null && !itemsLoading) setCapturing(totalCount === 0);
  }, [capturing, itemsLoading, totalCount]);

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
          <Link href={`/print/projects/${project.id}`} target="_blank"
            className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 font-medium text-[var(--navy)] hover:border-[var(--primary)]">
            Export PDF
          </Link>
          <button type="button" onClick={() => setSharing(true)}
            className={`rounded-lg px-2.5 py-1.5 font-semibold ${project.coach_shared ? "border border-[var(--success)] bg-[var(--success-bg)] text-[var(--success)]" : "bg-[var(--primary)] text-white"}`}>
            {project.coach_shared ? "✓ Shared with coach" : "Share with coach"}
          </button>
        </div>
        {sharing && <CoachShareDialog project={project} onClose={() => setSharing(false)} />}
      </div>

      {/* Project Title */}
      <input
        aria-label="Project title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => void titleSave.flush()}
        className="w-full bg-transparent text-[28px] font-semibold tracking-tight text-[var(--navy)] outline-none"
      />

      {/* R: Result. The project's goal (what do I want?) with progress. */}
      <section aria-labelledby="rpm-result" className={rpmCard}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className={rpmDot}>R</span>
          <h2 id="rpm-result" className={rpmLabel}>Result</h2>
          <span className="text-xs text-[var(--muted)]">· What do I want?</span>
        </div>
        {goal && (
          <EditText
            key={goal.id}
            value={goal.goal}
            onSave={(v) => v.trim() && v.trim() !== goal.goal && void updateGoal({ goal: v.trim() })}
            label="Project goal"
            placeholder="What is the finite outcome?"
            wrap
            className="w-full bg-transparent text-lg font-semibold leading-7 tracking-tight text-[var(--navy)] outline-none md:text-xl"
          />
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="h-2 min-w-40 flex-1 overflow-hidden rounded-full bg-[var(--primary-soft)]">
            <div className="h-full rounded-full bg-[var(--primary)] transition-all duration-300" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-xs font-semibold text-[var(--primary)]">{doneCount} of {totalCount} actions done ({pct}%)</span>
          {goal && (
            <RoleSelect areaId={project.area_id} value={goal.role_id} onChange={(role_id) => void updateGoal({ role_id })}
              className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-xs text-[var(--navy)] outline-none" />
          )}
        </div>
      </section>

      {/* P: Purpose (why do I want it?). */}
      <section aria-labelledby="rpm-purpose" className={rpmCard}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={rpmDot}>P</span>
            <h2 id="rpm-purpose" className={rpmLabel}>Purpose</h2>
            <span className="text-xs text-[var(--muted)]">· Why do I want it?</span>
          </div>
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
      </section>

      {/* M: Massive Action Plan, in order of operations once sequenced. Capture & chunk sits behind a button. */}
      <section aria-labelledby="rpm-plan" className={rpmCard}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={rpmDot}>M</span>
            <h2 id="rpm-plan" className={rpmLabel}>Massive Action Plan ({totalCount})</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setCapturing((v) => !v)} aria-expanded={showCapture}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 text-xs font-semibold text-[var(--navy)] hover:border-[var(--primary)]">
              <PencilLine className="size-3.5" aria-hidden="true" /> Capture &amp; chunk
            </button>
            {openCount > 1 && (
              <Link href={`/projects/${project.id}/sequence`}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 text-xs font-semibold text-white">
                <ArrowDownUp className="size-3.5" aria-hidden="true" /> Sort &amp; sequence
              </Link>
            )}
          </div>
        </div>
        {showCapture && (
          <div className="mb-4">
            <BrainDumpPlanner
              project={project}
              loadByDate={loadByDate}
              onScheduled={() => {
                setSavedMsg("Scheduled");
                setTimeout(() => setSavedMsg(null), 2000);
              }}
            />
          </div>
        )}
        {projectItems.length === 0 ? (
          <p className="text-xs text-[var(--muted)]">No actions yet. Add one below, or use Capture &amp; chunk for a batch.</p>
        ) : (
          <ProjectActionGroups project={project} items={projectItems} milestones={milestones} />
        )}
        <AddProjectAction project={project} />
      </section>

      {/* Tracking: milestones and weekly rhythm, at the bottom. */}
      {paceOwner && (
        <div className="space-y-6 rounded-xl border border-[var(--line)] bg-white p-5">
          <Milestones owner={paceOwner} actions={itemsLoading ? undefined : projectItems}
            actionOwner={{ area_id: project.area_id, project_id: project.id }} />
          <WeeklyRhythm owner={paceOwner} />
        </div>
      )}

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

const rpmCard = "rounded-xl border border-[var(--line)] bg-white p-4 md:p-5";
const rpmDot = "grid size-6 shrink-0 place-items-center rounded-full bg-[var(--navy)] text-xs font-bold text-white";
const rpmLabel = "text-xs font-bold uppercase tracking-wider text-[var(--navy)]";

function plainText(html: string) {
  const text = new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";
  return text.replace(/\s+/g, " ").trim() || null;
}
