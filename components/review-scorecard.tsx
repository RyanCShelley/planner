"use client";

// B8: the weekly review opens on what last week added up to, which goals have gone quiet, and a summary draft.
import Link from "next/link";
import { ReviewCheckins } from "./review-checkins";
import { useState } from "react";
import { db, goalHref, mutate, saveReviewSummary, useAreaRoles, useCheckins, useCompletionsSince, useGoalActivity, useLifeValues, useReview } from "@/lib/data";
import { useWins } from "@/lib/celebrations";
import { addDays, today, weekStart } from "@/lib/dates";
import { AreaIcon } from "@/lib/icons";
import { askHelm } from "@/lib/integrations";
import { notify } from "@/lib/task-moves";
import { ReviewNeeds } from "@/components/review-needs";
import { HELM_BUSY, HelmWorkingLabel } from "@/components/ui/helm-working";
import type { Area, Completion, Goal, GoalActivity, Project } from "@/lib/types";

/** A goal with no completed action for this long is idle. */
export const IDLE_DAYS = 14;
const DAY_MS = 86_400_000;

const localDay = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
};
const shortDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export type AreaScore = {
  area: Area | null;
  done: number;
  goals: { goal: Goal; done: number }[];
  roles: { name: string; icon: string; done: number }[];
};

/** Completions per area, with the goals and roles they served. Areas with nothing done still get a row. */
export function scoreAreas(completions: Completion[], areas: Area[], goals: Goal[], roles: { id: string; name: string; icon: string }[]): AreaScore[] {
  const rows: AreaScore[] = areas.map((area) => ({ area, done: 0, goals: [], roles: [] }));
  const unassigned: AreaScore = { area: null, done: 0, goals: [], roles: [] };
  for (const c of completions) {
    const row = rows.find((r) => r.area?.id === c.area_id) ?? unassigned;
    row.done += 1;
    const goal = goals.find((g) => g.id === c.goal_id);
    if (goal) {
      const entry = row.goals.find((g) => g.goal.id === goal.id);
      if (entry) entry.done += 1;
      else row.goals.push({ goal, done: 1 });
    }
    const role = roles.find((r) => r.id === c.role_id);
    if (role) {
      const entry = row.roles.find((r) => r.name === role.name);
      if (entry) entry.done += 1;
      else row.roles.push({ name: role.name, icon: role.icon, done: 1 });
    }
  }
  for (const r of [...rows, unassigned]) {
    r.goals.sort((a, b) => b.done - a.done);
    r.roles.sort((a, b) => b.done - a.done);
  }
  return unassigned.done ? [...rows, unassigned] : rows;
}

export type IdleGoal = { goal: Goal; lastDone: number | null; quietSince: number; days: number };

/**
 * Active goals with no completed action for IDLE_DAYS or more. The clock starts at the latest of the goal's last
 * completion, its start date and the last time Keep was pressed. Goals of paused or finished projects are left out.
 */
export function idleGoals(goals: Goal[], activity: GoalActivity[], projects: Project[], now = Date.now()): IdleGoal[] {
  return goals
    .filter((g) => g.status === "active")
    .filter((g) => !!g.project_id && projects.find((p) => p.id === g.project_id)?.status === "active")
    .map((goal) => {
      const last = activity.find((a) => a.goal_id === goal.id)?.last_done_at;
      const lastDone = last ? new Date(last).getTime() : null;
      const quietSince = Math.max(lastDone ?? 0, localDay(goal.start_date), goal.idle_kept_at ? new Date(goal.idle_kept_at).getTime() : 0);
      return { goal, lastDone, quietSince, days: Math.floor((now - quietSince) / DAY_MS) };
    })
    .filter((g) => g.days >= IDLE_DAYS)
    .sort((a, b) => b.days - a.days);
}

export function Scorecard({ areas, goals, projects, loading: parentLoading = false }: { areas: Area[]; goals: Goal[]; projects: Project[]; loading?: boolean }) {
  const t = today();
  const since = addDays(t, -6);
  const completions = useCompletionsSince(since);
  const activity = useGoalActivity();
  const { roles } = useAreaRoles();
  const scores = scoreAreas(completions ?? [], areas, goals, roles);
  const idle = idleGoals(goals, activity ?? [], projects);
  const total = completions?.length ?? 0;
  const touched = new Set((completions ?? []).map((c) => c.goal_id).filter(Boolean)).size;
  const wins = useWins();
  const checkins = useCheckins(since);
  const values = useLifeValues();
  const ready = !parentLoading && completions !== null && activity !== null && !wins.loading && !checkins.loading && !values.loading;
  const loading = !ready;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-[var(--navy)]">1. Last week&apos;s scorecard</h2>
        <p className="text-sm text-[var(--muted)]">
          {shortDate(localDay(since))} to {shortDate(localDay(t))}
          {!loading && ` · ${total} ${total === 1 ? "action" : "actions"} done, ${touched} ${touched === 1 ? "goal" : "goals"} touched`}
        </p>
      </div>

      {/* Until last week's numbers arrive, hold the space: otherwise the wins, needs and areas pop in above the
          summary and push it (and the Next button) down the screen. */}
      {loading ? <p aria-busy="true" className="min-h-[100dvh] text-sm text-[var(--muted)]">Adding up last week…</p> : <>
      <ReviewNeeds since={since} wins={wins.wins} />

      <ReviewCheckins since={since} areas={areas} checkins={checkins.checkins} values={values.values} />

      <h3 className="text-sm font-semibold text-[var(--navy)]">By area</h3>
      <ul aria-label="Scorecard by area" className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
        {scores.map((s) => {
          const name = s.area?.name ?? "No area";
          return (
            <li key={s.area?.id ?? "none"} aria-label={name} className="space-y-1.5 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <AreaIcon icon={s.area?.icon ?? "house"} color={s.area?.color} className="size-4 shrink-0" />
                <span className="flex-1 text-sm font-medium text-[var(--navy)]">{name}</span>
                <span className={`text-sm tabular-nums ${s.done ? "font-semibold text-[var(--navy)]" : "text-[var(--muted)]"}`}>
                  {s.done} done
                </span>
                <span className="w-24 text-right text-xs text-[var(--muted)]">
                  {s.goals.length} {s.goals.length === 1 ? "goal" : "goals"} touched
                </span>
              </div>
              {(s.goals.length > 0 || s.roles.length > 0) && (
                <div className="flex flex-wrap gap-1.5 pl-6 text-xs">
                  {s.goals.map(({ goal, done }) => (
                    <Link key={goal.id} href={goalHref(goal)} className="rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[var(--primary)] hover:underline">
                      {goal.goal} · {done}{goal.weekly_target ? ` of ${goal.weekly_target}` : ""}
                    </Link>
                  ))}
                  {s.roles.map((r) => (
                    <span key={r.name} className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] px-2 py-0.5 text-[var(--navy)]">
                      <AreaIcon icon={r.icon} color={s.area?.color} className="size-3" />As {r.name}: {r.done}
                    </span>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <IdleGoals idle={idle} loading={loading} />
      <SummaryDraft scores={scores} idle={idle} total={total} touched={touched} />
      </>}
    </div>
  );
}

function IdleGoals({ idle, loading }: { idle: IdleGoal[]; loading: boolean }) {
  const [shrinking, setShrinking] = useState<string | null>(null);
  if (loading) return null;
  return (
    <section aria-labelledby="idle-heading" className="space-y-2">
      <h3 id="idle-heading" className="text-sm font-semibold text-[var(--navy)]">Quiet for {IDLE_DAYS}+ days</h3>
      {idle.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Every active goal has moved in the last {IDLE_DAYS} days.</p>
      ) : (
        <ul className="space-y-2">
          {idle.map((g) => (
            <li key={g.goal.id} aria-label={g.goal.goal} className="rounded-xl border border-[var(--line)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <Link href={goalHref(g.goal)} className="text-sm font-medium text-[var(--navy)] hover:underline">{g.goal.goal}</Link>
                  <p className="text-xs text-[var(--muted)]">
                    {g.lastDone ? `Last action ${shortDate(g.lastDone)}` : "No actions yet"} · quiet {g.days} days
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => void keep(g.goal)} className={btn}>Keep</button>
                  <button type="button" aria-expanded={shrinking === g.goal.id} onClick={() => setShrinking(shrinking === g.goal.id ? null : g.goal.id)} className={btn}>Shrink</button>
                  <button type="button" onClick={() => void drop(g.goal)} className={`${btn} hover:text-[var(--danger)]`}>Drop</button>
                </div>
              </div>
              {shrinking === g.goal.id && <ShrinkForm goal={g.goal} onDone={() => setShrinking(null)} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const btn = "h-8 rounded-[var(--radius-control)] border border-[var(--line)] px-3 text-xs font-medium text-[var(--navy)] hover:border-[var(--primary)]";

const keep = (goal: Goal) => mutate(db().from("goals").update({ idle_kept_at: new Date().toISOString() }).eq("id", goal.id));

/** Drop an idle goal: every listed goal belongs to a project, so the project is paused. Undo brings it back. */
async function drop(goal: Goal) {
  const id = goal.project_id;
  if (!id) return;
  if (await mutate(db().from("projects").update({ status: "paused" }).eq("id", id))) {
    notify({ message: "Project paused", undo: () => void mutate(db().from("projects").update({ status: "active" }).eq("id", id)) });
  }
}

/** Make the goal smaller: its wording and weekly target (blank turns it off). */
function ShrinkForm({ goal, onDone }: { goal: Goal; onDone: () => void }) {
  const [text, setText] = useState(goal.goal);
  const [weekly, setWeekly] = useState(goal.weekly_target ? String(goal.weekly_target) : "");
  const [busy, setBusy] = useState(false);
  const input = "h-9 rounded-[var(--radius-control)] border border-[var(--line)] bg-white px-2.5 text-sm text-[var(--navy)] outline-none focus:border-[var(--primary)]";
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    const n = Math.max(0, Math.floor(Number(weekly) || 0));
    const patch: Partial<Goal> = { goal: text.trim(), weekly_target: n || null, idle_kept_at: new Date().toISOString() };
    const ok = await mutate(db().from("goals").update(patch).eq("id", goal.id));
    setBusy(false);
    if (ok) onDone();
  }
  return (
    <form onSubmit={save} aria-label={`Shrink ${goal.goal}`} className="mt-3 flex flex-wrap items-end gap-3 border-t border-[var(--line)] pt-3 text-xs text-[var(--muted)]">
      <label className="flex min-w-48 flex-1 flex-col gap-1">Goal
        <input value={text} onChange={(e) => setText(e.target.value)} className={input} />
      </label>
      <label className="flex w-28 flex-col gap-1">Per week
        <input type="number" min={0} inputMode="numeric" placeholder="Off" value={weekly} onChange={(e) => setWeekly(e.target.value)} className={input} />
      </label>
      <button type="submit" disabled={busy || !text.trim()} className="h-9 rounded-[var(--radius-control)] bg-[var(--primary)] px-4 text-sm font-semibold text-white disabled:opacity-50">Save</button>
    </form>
  );
}

/** The review week a summary belongs to: the Monday of the week that ended most recently (yesterday's week). */
export const reviewWeek = (from = today()) => weekStart(addDays(from, -1));

/** A Sonnet summary of the scorecard: a draft until Accept saves it to the week's review. */
function SummaryDraft({ scores, idle, total, touched }: { scores: AreaScore[]; idle: IdleGoal[]; total: number; touched: number }) {
  const week = reviewWeek();
  const saved = useReview(week);
  const [draft, setDraft] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  async function write() {
    setBusy(true);
    try {
      const facts = {
        actions_done: total,
        goals_touched: touched,
        areas: scores.map((s) => ({
          area: s.area?.name ?? "No area",
          done: s.done,
          goals: s.goals.map((g) => ({ goal: g.goal.goal, done: g.done, weekly_target: g.goal.weekly_target })),
          roles: s.roles.map((r) => ({ role: r.name, done: r.done })),
        })),
        idle_goals: idle.map((g) => ({ goal: g.goal.goal, quiet_days: g.days })),
      };
      const text = await askHelm(
        "Write a short summary of my past week for my weekly review, from this scorecard only: 3 to 5 plain sentences, " +
          "no headings or bullets, no praise or guilt. Say where effort went, which goals moved, and name any idle goals. " +
          `Scorecard (last 7 days):\n${JSON.stringify(facts)}`,
      );
      setDraft(text.trim());
      setEditing(false);
    } catch {
      // askHelm already showed the error; the button stays available to retry.
    } finally {
      setBusy(false);
    }
  }
  async function accept() {
    if (draft === null || !draft.trim()) return;
    if (await saveReviewSummary(week, draft.trim())) {
      setDraft(null);
      setEditing(false);
    }
  }

  return (
    <section aria-labelledby="summary-heading" className="space-y-2 border-t border-[var(--line)] pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 id="summary-heading" className="text-sm font-semibold text-[var(--navy)]">Summary</h3>
        {draft === null && (
          <button type="button" disabled={busy} onClick={() => void write()} className={`${btn} disabled:opacity-50 ${busy ? HELM_BUSY : ""}`}>
            {busy ? <HelmWorkingLabel label="Drafting…" /> : saved?.summary ? "Redraft" : "Draft summary"}
          </button>
        )}
      </div>
      {draft !== null ? (
        <div className="space-y-2 rounded-xl border border-dashed border-[var(--primary)] p-3">
          <span className="inline-block rounded-md bg-[var(--idea-bg)] px-1.5 text-[11px] font-medium text-[var(--idea)]">Not saved</span>
          {editing ? (
            <textarea aria-label="Summary draft" value={draft} onChange={(e) => setDraft(e.target.value)} rows={5}
              className="w-full rounded-[var(--radius-control)] border border-[var(--line)] p-2.5 text-sm text-[var(--navy)] outline-none focus:border-[var(--primary)]" />
          ) : (
            <p className="whitespace-pre-wrap text-sm text-[var(--navy)]">{draft}</p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDraft(null)} className="h-8 px-2 text-xs text-[var(--muted)] hover:text-[var(--navy)]">Discard</button>
            {!editing && <button type="button" onClick={() => setEditing(true)} className={btn}>Edit</button>}
            <button type="button" disabled={!draft.trim()} onClick={() => void accept()}
              className="h-8 rounded-[var(--radius-control)] bg-[var(--primary)] px-3 text-xs font-semibold text-white disabled:opacity-50">Accept</button>
          </div>
        </div>
      ) : saved?.summary ? (
        <div className="space-y-1">
          <p className="whitespace-pre-wrap text-sm text-[var(--navy)]">{saved.summary}</p>
          <button type="button" onClick={() => { setDraft(saved.summary); setEditing(true); }} className="text-xs text-[var(--primary)] hover:underline">Edit</button>
        </div>
      ) : (
        <p className="text-sm text-[var(--muted)]">Helm can draft a few sentences from the numbers above. Nothing is saved until you accept it.</p>
      )}
    </section>
  );
}
