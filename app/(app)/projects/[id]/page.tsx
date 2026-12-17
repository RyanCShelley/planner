"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { db, mutate, useAreas, useGoals, useItems, useMilestones, useProjects } from "@/lib/data";
import { EditText } from "@/components/plan-ui";
import { RoleSelect } from "@/components/role-ui";
import { CoachShareDialog } from "@/components/coach-share";
import { PlanView } from "@/components/plan-view";
import { GroupStep, IdeasStep, ScheduleStep, SharpenStep, Stepper, firstStep, isMust, stepsDone, type Step } from "@/components/project-plan";
import { today } from "@/lib/dates";
import type { Project } from "@/lib/types";
import { useAutosave } from "@/lib/use-autosave";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { areas } = useAreas();
  const { projects, loading } = useProjects();
  const { goals } = useGoals();
  const { items: allItems, loading: itemsLoading } = useItems({ open: false, ideas: true });
  const { milestones } = useMilestones();

  const project = projects.find((x) => x.id === id);
  // Every project has exactly one goal (made with the project); it is what the Goal box edits.
  const goal = goals.find((g) => g.project_id === id);

  const [title, setTitle] = useState("");
  // Which project the title field was filled from; until then nothing is shown or saved.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [details, setDetails] = useState(false);
  // Which plan step is open; null until the project loads, then the first step not done yet.
  const [step, setStep] = useState<Step | null>(null);
  // "plan" = My plan (what, when, how); "steps" = the six steps. Null until the project loads.
  const [view, setView] = useState<"plan" | "steps" | null>(null);
  const goTo = (s: Step) => {
    // "By when" is the date on the Result card: jump to it rather than open a panel.
    if (s === "when") return document.getElementById("project-by-when")?.focus();
    setStep(s);
  };

  useEffect(() => {
    if (!project) return;
    setTitle(project.title);
    setLoadedId(project.id);
  }, [project?.id]);

  // The title saves as you type, and when you leave the page.
  const titleSave = useAutosave(title, project && loadedId === project.id ? project.title : undefined, async (v) => {
    if (!v.trim() || v.trim() === project?.title) return;
    if (!(await mutate(db().from("projects").update({ title: v.trim() }).eq("id", id)))) throw new Error("not saved");
  });

  const projectItems = useMemo(() => allItems.filter((i) => i.project_id === id), [allItems, id]);
  // Progress counts the Musts: ideas aren't decided and Maybes aren't needed for the result.
  const musts = projectItems.filter(isMust);
  const doneCount = musts.filter((i) => i.done_at).length;
  const totalCount = musts.length;
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;
  // The result counts as written once it says more than the project title it starts as.
  const resultSet = !!goal && !!goal.goal.trim() && goal.goal.trim() !== project?.title.trim();
  const done = project ? stepsDone(resultSet, project, projectItems) : null;
  const ready = !!project && !!goal && loadedId === project.id && !itemsLoading;
  useEffect(() => {
    if (!ready || !done || step !== null) return;
    setStep(firstStep(done));
    // Once every Must has a date, the project opens on My plan.
    setView(done.schedule ? "plan" : "steps");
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
            aria-label="Area"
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
          {/* iPhone: dates, status and PDF sit behind Details so the title and the steps come first. */}
          <button type="button" onClick={() => setDetails((d) => !d)} aria-expanded={details}
            className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 font-medium text-[var(--navy)] md:hidden">
            Details {details ? "▴" : "▾"}
          </button>
          <div className={`${details ? "flex" : "hidden"} w-full flex-wrap items-center gap-2 md:flex md:w-auto`}>
            <span className="text-[var(--muted)]">Started</span>
            <input
              type="date"
              aria-label="Start date"
              value={project.start_date ?? ""}
              onChange={(e) => update({ start_date: e.target.value || null })}
              className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-[var(--navy)] outline-none"
            />
            <select
              aria-label="Status"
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
          </div>
          <button type="button" onClick={() => setSharing(true)}
            className={`rounded-lg px-2.5 py-1.5 font-semibold ${project.coach_shared ? "border border-[var(--success)] bg-[var(--success-bg)] text-[var(--success)]" : "bg-[var(--primary)] text-white"}`}>
            {project.coach_shared ? "✓ Shared with coach" : "Share with coach"}
          </button>
        </div>
      </div>
      {sharing && <CoachShareDialog project={project} onClose={() => setSharing(false)} />}

      {/* Project Title */}
      {/* A textarea so a long title wraps on iPhone; Enter still ends the edit. */}
      <textarea
        aria-label="Project title"
        rows={1}
        value={title}
        ref={(el) => { if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; } }}
        onChange={(e) => { setTitle(e.target.value.replace(/\n/g, " ")); e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
        onBlur={() => void titleSave.flush()}
        className="block w-full resize-none overflow-hidden bg-transparent text-[24px] font-semibold leading-tight tracking-tight text-[var(--navy)] outline-none md:text-[28px]"
      />

      {view === "plan" && goal && (
        <PlanView project={project} result={goal.goal} items={projectItems} onEdit={() => { setStep("schedule"); setView("steps"); }} />
      )}

      {view === "steps" && step && done && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Stepper step={step} done={done} onStep={goTo} />
          {done.schedule && (
            <button type="button" onClick={() => setView("plan")}
              className="min-h-9 rounded-lg bg-[var(--primary)] px-3 text-xs font-semibold text-white">See my plan →</button>
          )}
        </div>
      )}

      {view === "steps" && (<>
      {/* 1 + 2: Result and By when. Always on top: every step works toward it. */}
      <section aria-labelledby="rpm-result" className={rpmCard}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className={rpmDot}>1</span>
          <h2 id="rpm-result" className={rpmLabel}>Result</h2>
          <span className="text-xs text-[var(--muted)]">· What does it look like when you&apos;ve got it?</span>
        </div>
        {goal && (
          <EditText
            key={goal.id}
            value={goal.goal}
            onSave={(v) => v.trim() && v.trim() !== goal.goal && void updateGoal({ goal: v.trim() })}
            label="Project goal"
            placeholder="What does it look like when you've got it?"
            wrap
            className="w-full bg-transparent text-lg font-semibold leading-7 tracking-tight text-[var(--navy)] outline-none md:text-xl"
          />
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className={rpmDot}>2</span>
          <label htmlFor="project-by-when" className={rpmLabel}>By when</label>
          <input id="project-by-when" type="date" value={project.finish_date ?? ""} onChange={(e) => update({ finish_date: e.target.value || null })}
            className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-sm font-semibold text-[var(--navy)] outline-none focus:border-[var(--primary)]" />
          {weeksLeft(project.finish_date) && <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-semibold text-[var(--navy)]">{weeksLeft(project.finish_date)}</span>}
          {!project.finish_date && <span className="text-xs text-[var(--muted)]">When do you believe you&apos;ll reach it?</span>}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="h-2 min-w-40 flex-1 overflow-hidden rounded-full bg-[var(--primary-soft)]">
            <div className="h-full rounded-full bg-[var(--primary)] transition-all duration-300" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-xs font-semibold text-[var(--primary)]">{doneCount} of {totalCount} musts done ({pct}%)</span>
          {goal && (
            <RoleSelect areaId={project.area_id} value={goal.role_id} onChange={(role_id) => void updateGoal({ role_id })}
              className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-xs text-[var(--navy)] outline-none" />
          )}
        </div>
      </section>

      {step === "result" && (
        <section aria-label="Next step" className={`${rpmCard} flex flex-wrap items-center justify-between gap-3`}>
          <p className="text-sm text-[var(--muted)]">
            {resultSet ? "Result written. Set a by-when date above, then capture ideas for how to get there." : "Write the result above: what does it look like when you've got it?"}
          </p>
          <button type="button" onClick={() => goTo("ideas")} disabled={!resultSet}
            className="min-h-9 rounded-lg bg-[var(--primary)] px-3 text-xs font-semibold text-white disabled:opacity-40">Next: capture ideas →</button>
        </section>
      )}
      {step === "ideas" && <IdeasStep key={`ideas-${project.id}`} project={project} items={projectItems} onNext={() => goTo("sharpen")} />}
      {step === "sharpen" && <SharpenStep key={`sharpen-${project.id}`} project={project} items={projectItems} onNext={() => goTo("group")} />}
      {step === "group" && <GroupStep key={`group-${project.id}`} project={project} items={projectItems} onNext={() => goTo("schedule")} />}
      {step === "schedule" && <ScheduleStep key={`schedule-${project.id}`} project={project} items={projectItems} milestones={milestones.filter((m) => m.goal_id === goal?.id)} result={goal?.goal ?? project.title} />}
      </>)}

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

/** "10 weeks from today", "3 days from today", "2 weeks ago". */
function weeksLeft(by: string | null) {
  if (!by) return null;
  const days = Math.round((new Date(`${by}T12:00:00`).getTime() - new Date(`${today()}T12:00:00`).getTime()) / 86400000);
  if (days === 0) return "Today";
  const n = Math.abs(days) >= 14 ? Math.round(Math.abs(days) / 7) : Math.abs(days);
  const unit = Math.abs(days) >= 14 ? "week" : "day";
  return `${n} ${unit}${n === 1 ? "" : "s"} ${days > 0 ? "from today" : "ago"}`;
}

const rpmCard = "rounded-xl border border-[var(--line)] bg-white p-4 md:p-5";
const rpmDot = "grid size-6 shrink-0 place-items-center rounded-full bg-[var(--navy)] text-xs font-bold text-white";
const rpmLabel = "text-xs font-bold uppercase tracking-wider text-[var(--navy)]";
