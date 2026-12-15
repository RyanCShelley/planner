"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { RichText } from "@/components/rich-text";
import { db, mutate, useAreas, useGoals, useItems, useProjects } from "@/lib/data";
import { EditText } from "@/components/plan-ui";
import { RoleSelect } from "@/components/role-ui";
import { AddProjectAction } from "@/components/add-project-action";
import { ProjectActionGroups } from "@/components/project-actions";
import { CoachShareDialog } from "@/components/coach-share";
import { OrderStep, PartsStep, Stepper, firstStep, stepsDone, type Step } from "@/components/break-it-down";
import type { ChunkOrder, Project } from "@/lib/types";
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
  const [sharing, setSharing] = useState(false);
  // Which Break it down step is open; null until the project loads, then the first step not done yet.
  const [step, setStep] = useState<Step | null>(null);
  // Parts just saved in step 2, used by step 3 until the project reloads with them.
  const [justSaved, setJustSaved] = useState<ChunkOrder[] | null>(null);
  const goTo = (s: Step) => { setJustSaved(null); setStep(s); };

  useEffect(() => {
    if (!project) return;
    setTitle(project.title);
    setPurpose(project.purpose ?? "");
    setLoadedId(project.id);
  }, [project?.id]);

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
  // The result counts as written once it says more than the project title it starts as.
  const resultSet = !!goal && !!goal.goal.trim() && goal.goal.trim() !== project?.title.trim();
  const done = project ? stepsDone(resultSet, project, projectItems) : null;
  const ready = !!project && !!goal && loadedId === project.id;
  useEffect(() => {
    if (ready && done && step === null) setStep(firstStep(done));
  }, [ready, done, step]);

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

      {step && done && <Stepper step={step} done={done} onStep={goTo} />}

      {/* R: Result (define done). The project's goal, with progress. Always on top: every step works toward it. */}
      <section aria-labelledby="rpm-result" className={rpmCard}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className={rpmDot}>R</span>
          <h2 id="rpm-result" className={rpmLabel}>Result</h2>
          <span className="text-xs text-[var(--muted)]">· Define done: what is true when this is finished?</span>
        </div>
        {goal && (
          <EditText
            key={goal.id}
            value={goal.goal}
            onSave={(v) => v.trim() && v.trim() !== goal.goal && void updateGoal({ goal: v.trim() })}
            label="Project goal"
            placeholder="What is true when this is done?"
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

      {step === "result" && (
        <section aria-label="Next step" className={`${rpmCard} flex flex-wrap items-center justify-between gap-3`}>
          <p className="text-sm text-[var(--muted)]">
            {resultSet ? "Result written. Next, break it into the main pieces it takes to get there." : "Write the result above in one line: what is true when this project is done?"}
          </p>
          <button type="button" onClick={() => goTo("parts")} disabled={!resultSet}
            className="min-h-9 rounded-lg bg-[var(--primary)] px-3 text-xs font-semibold text-white disabled:opacity-40">Next: break it into parts →</button>
        </section>
      )}
      {step === "parts" && (
        <PartsStep key={`parts-${project.id}`} project={project} items={projectItems} onNext={(saved) => { setJustSaved(saved); setStep("order"); }} />
      )}
      {step === "order" && (
        <OrderStep key={`order-${project.id}`} project={justSaved ? { ...project, chunk_order: justSaved } : project}
          items={projectItems} onNext={() => goTo("actions")} onBack={() => goTo("parts")} />
      )}
      {step === "actions" && (
        <section aria-labelledby="rpm-plan" className={rpmCard}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={rpmDot}>4</span>
              <h2 id="rpm-plan" className={rpmLabel}>Plan the actions ({totalCount})</h2>
              <span className="text-xs text-[var(--muted)]">· Parts in order</span>
            </div>
            <button type="button" onClick={() => goTo("order")} className="min-h-8 text-xs font-semibold text-[var(--primary)]">Edit parts or order</button>
          </div>
          {projectItems.length === 0 && !(project.chunk_order ?? []).length ? (
            <p className="text-xs text-[var(--muted)]">No actions yet. Add one below, or break the result into parts first.</p>
          ) : (
            <ProjectActionGroups project={project} items={projectItems} milestones={[]} />
          )}
          <AddProjectAction project={project} />
        </section>
      )}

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
