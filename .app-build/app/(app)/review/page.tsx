"use client";

import { stripHtml } from "@/lib/text";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { db, mutate, useAreas, useGoals, useItems, useLifePlanDocs, useMilestones, useProjects } from "@/lib/data";
import { addTasks } from "@/lib/auto-area";
import { addDays, today } from "@/lib/dates";
import { shortRange } from "@/lib/fmt";
import { fetchCalendarEvents, type CalendarEvent } from "@/lib/integrations";
import { BatchStep, CaptureStep, TeamworkStep, useTeamworkWeek } from "@/components/plan-week";
import { WeekBoard } from "@/components/week-board";
import { ItemSheet } from "@/components/item-sheet";
import type { Item, Project } from "@/lib/types";
import { Scorecard } from "@/components/review-scorecard";
import { deleteTask, INBOX, isInbox, isSomeday, moveTask, onDay } from "@/lib/task-moves";

// Ryan, 2026-12-15: the Review looks back, then plans the week (his deck's weekly flow).
const STEPS = [
  "Last Week's Scorecard",
  "Life Plan & Resolutions",
  "Past Meetings",
  "Review Projects",
  "Someday / Maybe",
  "Capture",
  "Batch",
  "Teamwork",
  "Plan the days",
] as const;
const PLAN_FROM = 6;

function mondayOfWeek(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}


/** "Tue, Nov 24 · 10:00 AM" in the viewer's own time zone. */
function meetingWhen(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${day} · ${time}`;
}

/** Real meetings only, one row per meeting even when it sits on several calendars, oldest first. */
function onlyMeetings(events: CalendarEvent[], from: Date, to: Date): CalendarEvent[] {
  const seen = new Set<string>();
  return events
    .filter((e) => e.meeting && new Date(e.start) >= from && new Date(e.start) < to)
    .filter((e) => {
      const key = `${e.title}|${e.start}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}

function MeetingRow({ event, label, verb }: { event: CalendarEvent; label: string; verb: string }) {
  const [state, setState] = useState<"idle" | "saving" | "added">("idle");
  async function add() {
    setState("saving");
    const when = new Date(event.start).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const ok = await addTasks({ title: `${verb}: ${event.title} (${when})` });
    setState(ok ? "added" : "idle");
  }
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
      <div className="min-w-0">
        <div className="truncate font-medium text-[var(--navy)]">{event.title}</div>
        <div className="text-xs text-[var(--muted)]">{meetingWhen(event.start)}</div>
      </div>
      {state === "added" ? (
        <Link href="/actions?show=nodate" className="shrink-0 rounded-lg px-3 py-1 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary-soft)]">
          ✓ Added, no date yet
        </Link>
      ) : (
        <button
          onClick={add}
          disabled={state === "saving"}
          className="shrink-0 rounded-lg border border-[var(--line)] px-3 py-1 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)] disabled:opacity-50"
        >
          {state === "saving" ? "Adding…" : label}
        </button>
      )}
    </div>
  );
}

const STORAGE_KEY = "helm:review:step:v6";
// Ryan, 2026-12-15: no time slots. Time blocks, Client work and Personal (9 to 11) became one Plan the days step.
const V5_STORAGE_KEY = "helm:review:step:v5";
const FROM_V5: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 9, 11: 9 };
// A review paused under the 9-step numbering (v4) resumes at the matching step of the new flow.
const V4_STORAGE_KEY = "helm:review:step:v4";
const FROM_V4: Record<number, number> = { 1: 1, 2: 2, 3: 7, 4: 3, 5: 9, 6: 4, 7: 5, 8: 9, 9: 9 };
// A review paused under the 11-step numbering (v3) resumes at the same place; Gather Loose Ends (3) and
// Process Notes (5) were removed on 2026-12-15, so those resume at the step after.
const V3_STORAGE_KEY = "helm:review:step:v3";
const FROM_V3: Record<number, number> = { 1: 1, 2: 2, 3: 7, 4: 7, 5: 3, 6: 3, 7: 9, 8: 4, 9: 5, 10: 9, 11: 9 };

export default function ReviewPage() {
  const [step, setStep] = useState(1);
  const [pastEvents, setPastEvents] = useState<CalendarEvent[]>([]);
  const [pausedMsg, setPausedMsg] = useState<string | null>(null);
  const [openItem, setOpenItem] = useState<Item | null>(null);

  const t = today();
  const planning = step >= 9; // the day board needs the room: the step list shrinks to numbers
  const thisMon = mondayOfWeek(t);
  const nextMon = addDays(thisMon, 7);

  const { areas, loading: areasLoading } = useAreas();
  const { items } = useItems({ open: false });
  const { goals, loading: goalsLoading } = useGoals();
  const { milestones } = useMilestones();
  const { projects, loading: projectsLoading } = useProjects();
  const { docs } = useLifePlanDocs();

  useEffect(() => {
    const v5 = window.localStorage.getItem(V5_STORAGE_KEY);
    if (v5) {
      window.localStorage.removeItem(V5_STORAGE_KEY);
      const moved = FROM_V5[Number(v5)];
      if (moved && !window.localStorage.getItem(STORAGE_KEY)) window.localStorage.setItem(STORAGE_KEY, String(moved));
    }
    const v3 = window.localStorage.getItem(V3_STORAGE_KEY);
    if (v3) {
      window.localStorage.removeItem(V3_STORAGE_KEY);
      const moved = FROM_V3[Number(v3)];
      if (moved && !window.localStorage.getItem(STORAGE_KEY)) window.localStorage.setItem(STORAGE_KEY, String(moved));
    }
    const v4 = window.localStorage.getItem(V4_STORAGE_KEY);
    if (v4) {
      window.localStorage.removeItem(V4_STORAGE_KEY);
      const moved = FROM_V4[Number(v4)];
      if (moved && !window.localStorage.getItem(STORAGE_KEY)) window.localStorage.setItem(STORAGE_KEY, String(moved));
    }
    // A link can open a given step (the Sunday needs check-in opens the scorecard).
    const asked = Number(new URLSearchParams(window.location.search).get("step"));
    const n = asked || Number(window.localStorage.getItem(STORAGE_KEY));
    if (n >= 1 && n <= STEPS.length) setStep(n);
  }, []);

  // Past: the last 7 days up to now. Upcoming: from now through the end of next week.
  useEffect(() => {
    const now = new Date();
    const [y, m, d] = t.split("-").map(Number);
    const weekAgo = new Date(y, m - 1, d - 7);
    fetchCalendarEvents(addDays(t, -7), t)
      .then((r) => setPastEvents(onlyMeetings(r.events, weekAgo, now)))
      .catch(() => {});
  }, [t]);

  const openItems = useMemo(() => items.filter((i) => !i.done_at), [items]);
  const inboxItems = useMemo(() => openItems.filter(isInbox), [openItems]);
  const somedayItems = useMemo(() => openItems.filter(isSomeday), [openItems]);
  // Maybes from projects (Sharpen step): kept off the plan until he makes one a Must here.
  const projectMaybes = useMemo(() => projects
    .filter((p) => p.status === "active")
    .map((p) => ({ project: p, items: openItems.filter((i) => i.project_id === p.id && i.maybe) }))
    .filter((g) => g.items.length > 0), [projects, openItems]);
  const activeProjects = useMemo(() => projects.filter((p) => p.status !== "done"), [projects]);
  const tw = useTeamworkWeek(nextMon);

  const resDoc = docs.find((d) => d.slug === "resolutions");
  const tgrDoc = docs.find((d) => d.slug === "think_and_grow_rich");

  function pauseAndSave() {
    window.localStorage.setItem(STORAGE_KEY, String(step));
    setPausedMsg(`Saved at Step ${step}`);
    setTimeout(() => setPausedMsg(null), 2200);
  }

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[var(--navy)]">Weekly Review</h1>
          <p className="text-xs text-[var(--muted)]">Looking back on {shortRange(addDays(t, -6), t)} · Planning {shortRange(nextMon, addDays(nextMon, 6))}</p>
        </div>
        <div className="flex items-center gap-2">
          {pausedMsg && <span className="text-xs font-medium text-[var(--primary)]">✓ {pausedMsg}</span>}
          <button
            onClick={pauseAndSave}
            className="rounded-full border border-[var(--line)] bg-[var(--surface-muted)] px-3.5 py-1.5 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)]"
          >
            Pause &amp; Save
          </button>
        </div>
      </header>

      <div className={`grid gap-6 ${planning ? "" : "lg:grid-cols-[240px_1fr]"}`}>
        <nav aria-label="Review steps" className={`flex gap-1.5 overflow-x-auto pb-2 ${planning ? "" : "lg:flex-col lg:overflow-visible lg:pb-0"}`}>
          {STEPS.map((label, idx) => {
            const n = idx + 1;
            const active = step === n;
            const done = step > n;
            const group = n === 1 ? "Look back" : n === PLAN_FROM ? "Plan the week" : null;
            return (
              <Fragment key={label}>
              {group && <span className={`shrink-0 self-center px-1 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)] ${planning ? "" : "lg:self-start"} ${n > 1 && !planning ? "lg:mt-3" : ""}`}>{group}</span>}
              <button
                onClick={() => setStep(n)}
                title={label}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-medium transition ${
                  active
                    ? "border-[var(--primary)] bg-white font-semibold text-[var(--navy)] shadow-xs"
                    : "border-transparent bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--navy)]"
                }`}
              >
                <span
                  className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                    active ? "bg-[var(--primary)] text-white" : done ? "bg-[var(--sun-strong)] text-white" : "bg-[var(--line)] text-[var(--navy)]"
                  }`}
                >
                  {n}
                </span>
                <span>{label}</span>
              </button>
              </Fragment>
            );
          })}
        </nav>

        <section className="rounded-2xl border border-[var(--line)] bg-white p-6">
          {step === 1 && <Scorecard areas={areas} goals={goals} projects={projects} loading={areasLoading || goalsLoading || projectsLoading} />}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold text-[var(--navy)]">2. Life Plan, Resolutions &amp; Vision</h2>
              <div className="rounded-xl border border-[var(--line)] border-l-4 border-l-[var(--primary)] bg-white p-4">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Mission &amp; Resolutions</span>
                  <span className="rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--primary)]">
                    {areas.length} Areas
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-[var(--text)]">
                  {resDoc?.body ? stripHtml(resDoc.body).slice(0, 320) : "Add your Mission & Resolutions in Life Plan."}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-white p-4">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Think &amp; Grow Rich — Financial Focus
                </div>
                <p className="text-sm leading-relaxed text-[var(--navy)]">
                  {tgrDoc?.body ? stripHtml(tgrDoc.body).slice(0, 320) : "Define your Financial Focus in Life Plan."}
                </p>
              </div>
              <Link
                href="/areas"
                className="inline-flex rounded-lg border border-[var(--line)] px-3.5 py-2 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)]"
              >
                Open Full Life Plan →
              </Link>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <h2 className="text-xl font-semibold text-[var(--navy)]">3. Past Week’s Meetings</h2>
              {pastEvents.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No meetings with other people in the last 7 days.</p>
              ) : (
                pastEvents.map((e) => <MeetingRow key={e.id} event={e} label="+ Add Follow-up" verb="Follow up" />)
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <h2 className="text-xl font-semibold text-[var(--navy)]">4. Review Projects</h2>
              {activeProjects.map((p) => {
                // Milestones are fixed goalposts; use the project goal's where it has any, else done/total actions.
                const goalId = goals.find((g) => g.project_id === p.id)?.id;
                const pMilestones = milestones.filter((m) => m.goal_id === goalId);
                const pItems = items.filter((i) => i.project_id === p.id);
                const byMilestones = pMilestones.length > 0;
                const total = byMilestones ? pMilestones.length : pItems.length;
                const done = byMilestones ? pMilestones.filter((m) => m.done_at).length : pItems.filter((i) => i.done_at).length;
                const pct = total ? Math.round((done / total) * 100) : 0;
                return (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    className="block rounded-xl border border-[var(--line)] p-4 transition hover:border-[var(--primary)]"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-medium text-[var(--navy)]">{p.title}</span>
                      <span className="rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--primary)]">
                        {done}/{total}{byMilestones ? " milestones" : ""} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--primary-soft)]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          background: "var(--primary)",
                        }}
                      />
                    </div>
                  </Link>
                );
              })}
              {activeProjects.length === 0 && <p className="text-sm text-[var(--muted)]">No active projects.</p>}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              <h2 className="text-xl font-semibold text-[var(--navy)]">5. Someday / Maybe</h2>
              {somedayItems.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">Nothing parked. Mark a task Someday / Maybe from its row menu.</p>
              ) : (
                somedayItems.map((i) => {
                  const daysOld = Math.max(0, Math.round((Date.now() - new Date(i.created_at).getTime()) / 86400000));
                  return (
                    <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
                      <div>
                        <div className="font-medium text-[var(--navy)]">{i.title}</div>
                        <div className="text-[11px] text-[var(--muted)]">Parked {daysOld}d ago</div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => moveTask(i, { ...onDay(nextMon), someday: false }, "Planned for next week")}
                          className="rounded-lg bg-[var(--primary)] px-3 py-1 text-xs font-medium text-white"
                        >
                          Activate This Week
                        </button>
                        <button
                          onClick={() => moveTask(i, INBOX)}
                          className="rounded-lg border border-[var(--line)] px-3 py-1 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)]"
                        >
                          Back to Tasks
                        </button>
                        <button
                          onClick={() => deleteTask(i)}
                          className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-xs text-[var(--danger)]"
                        >
                          Discard
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
              {projectMaybes.length > 0 && <ProjectMaybes groups={projectMaybes} />}
            </div>
          )}

          {step === 6 && <CaptureStep inbox={inboxItems.filter((i) => !i.chunk?.trim())} />}
          {step === 7 && <BatchStep items={openItems} />}
          {step === 8 && <TeamworkStep tw={tw} />}
          {step === 9 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-semibold text-[var(--navy)]">Plan the days</h2>
                <p className="text-xs text-[var(--muted)]">Put each task on the day you&apos;ll do it. Meetings come from Google Calendar; Teamwork tasks show on their due day.</p>
              </div>
              <WeekBoard monday={nextMon} items={openItems} areas={areas} onOpen={setOpenItem} teamwork={tw.tasks} />
              <div className="flex justify-end">
                <Link
                  href="/helm"
                  onClick={() => window.localStorage.removeItem(STORAGE_KEY)}
                  className="rounded-xl bg-[var(--primary)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--primary-hover)]"
                >
                  Set Week in Motion ✓
                </Link>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between border-t border-[var(--line)] pt-4">
            <button
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              disabled={step === 1}
              className="rounded-lg border border-[var(--line)] px-3.5 py-1.5 text-xs font-medium text-[var(--navy)] disabled:opacity-30"
            >
              ← Back
            </button>
            <span className="text-xs text-[var(--muted)]">Step {step} of {STEPS.length}</span>
            <button
              onClick={() => setStep((s) => Math.min(STEPS.length, s + 1))}
              disabled={step === STEPS.length}
              className="rounded-lg bg-[var(--primary)] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-30"
            >
              Next →
            </button>
          </div>
        </section>
      </div>
      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
    </div>
  );
}

/** Project Maybes, by project: make one a Must (it goes back to the project's plan, to be scheduled there). */
function ProjectMaybes({ groups }: { groups: { project: Project; items: Item[] }[] }) {
  return (
    <section aria-label="Project maybes" className="space-y-3 pt-2">
      <h3 className="text-sm font-semibold text-[var(--navy)]">Maybes from your projects</h3>
      {groups.map(({ project, items }) => (
        <div key={project.id} className="rounded-xl border border-[var(--line)] px-4 py-3">
          <Link href={`/projects/${project.id}`} className="text-xs font-semibold text-[var(--primary)] hover:underline">{project.title}</Link>
          <ul className="mt-1 divide-y divide-[var(--line)]">
            {items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1 text-[var(--navy)]">{i.title}</span>
                <button type="button" onClick={() => void mutate(db().from("items").update({ maybe: false }).eq("id", i.id))}
                  className="rounded-lg bg-[var(--primary)] px-3 py-1 text-xs font-medium text-white">Make it a Must</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
