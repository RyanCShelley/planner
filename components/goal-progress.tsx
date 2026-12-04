"use client";

import { useEffect, useRef, useState } from "react";
import type { Item, Milestone, PaceOwner } from "@/lib/types";
import { notify } from "@/lib/task-moves";
import { ActionRow, QuickAdd, type ActionOwner } from "./project-actions";
import { db, mutate, useCompletions, useMilestones, useWeekFreezes } from "@/lib/data";
import { today } from "@/lib/dates";
import { canFreeze, freezesLeft, lastFiveWeeks, paceRead, timeUsed, weekStates, type WeekState } from "@/lib/pacing";
import { EditText, field, fmtDate, ghost, small } from "./plan-ui";

/**
 * Milestones and a plain read of pace: milestones done against time used from start to target.
 * With `actions`, each milestone lists the actions attached to it. When the last of them is done, Helm asks
 * (a toast, and a button on the milestone) before marking the milestone done; it never ticks one by itself.
 */
export function Milestones({ owner, actions, actionOwner }: { owner: PaceOwner; actions?: Item[]; actionOwner?: ActionOwner }) {
  const { milestones, loading } = useMilestones(owner.goalId);
  const tick = (id: string) => mutate(db().from("milestones").update({ done_at: new Date().toISOString() }).eq("id", id));
  const ready = actions
    ? milestones.filter((m) => {
      const attached = actions.filter((a) => a.milestone_id === m.id);
      return !m.done_at && attached.length > 0 && attached.every((a) => a.done_at);
    })
    : [];
  useAskWhenReady(ready, tick, !!actions && !loading);
  const [title, setTitle] = useState("");
  const done = milestones.filter((m) => m.done_at).length;
  const used = timeUsed(owner.start, owner.target, today());
  const read = paceRead(done, milestones.length, used);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const sort = milestones.reduce((max, m) => Math.max(max, m.sort), -1) + 1;
    if (await mutate(db().from("milestones").insert({ goal_id: owner.goalId, title: title.trim(), sort }))) setTitle("");
  }
  const save = (id: string, patch: Record<string, unknown>) => mutate(db().from("milestones").update(patch).eq("id", id));
  async function move(index: number, by: -1 | 1) {
    const other = milestones[index + by];
    const current = milestones[index];
    if (!other) return;
    await save(current.id, { sort: other.sort });
    await save(other.id, { sort: current.sort === other.sort ? current.sort + by : current.sort });
  }

  return (
    <section aria-labelledby="milestones-heading" className="space-y-3">
      <h2 id="milestones-heading" className="text-base font-semibold tracking-tight">Milestones</h2>
      <div role="status" aria-label="Pace" className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm">
        <p>
          {milestones.length ? `${done} of ${milestones.length} milestones` : "No milestones yet"}
          {used !== null && <> · {Math.round(used * 100)}% of the time used</>}
        </p>
        {read && <p className="font-semibold">{read}</p>}
        {!milestones.length && used !== null && <p className="text-xs text-muted">Add milestones to see whether you&apos;re on pace.</p>}
      </div>
      <ul className="space-y-2">
        {milestones.map((m, index) => {
          const attached = actions?.filter((a) => a.milestone_id === m.id) ?? [];
          const attachedDone = attached.filter((a) => a.done_at).length;
          const loose = actions?.filter((a) => !a.milestone_id && !a.done_at) ?? [];
          return (
          <li key={m.id} aria-label={m.title} className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className={`flex flex-wrap items-center gap-2 p-2 ${m.done_at && !attached.length ? "opacity-60" : ""}`}>
            <DoneBox title={m.title} done={!!m.done_at} onChange={(done) => save(m.id, { done_at: done ? new Date().toISOString() : null })} />
            <EditText wrap value={m.title} onSave={(v) => v.trim() && save(m.id, { title: v.trim() })} label="Milestone"
              className={`min-w-[10rem] flex-1 resize-none bg-transparent text-sm font-medium outline-none ${m.done_at ? "line-through" : ""}`} />
            {ready.some((r) => r.id === m.id) && (
              <button type="button" onClick={() => void tick(m.id)}
                className="min-h-9 rounded-lg bg-[var(--success-bg)] px-2.5 text-xs font-semibold text-[var(--success)]">
                All actions done · Mark done
              </button>
            )}
            <input type="date" value={m.due_date ?? ""} onChange={(e) => save(m.id, { due_date: e.target.value || null })}
              aria-label={`Due date for ${m.title}`} className={small} />
            <span className="flex">
              <button type="button" onClick={() => void move(index, -1)} disabled={index === 0} aria-label={`Move ${m.title} up`} className="min-h-11 min-w-9 rounded-lg text-muted hover:bg-bg disabled:opacity-30">↑</button>
              <button type="button" onClick={() => void move(index, 1)} disabled={index === milestones.length - 1} aria-label={`Move ${m.title} down`} className="min-h-11 min-w-9 rounded-lg text-muted hover:bg-bg disabled:opacity-30">↓</button>
              <button type="button" onClick={() => void mutate(db().from("milestones").delete().eq("id", m.id))} aria-label={`Delete ${m.title}`} className="min-h-11 min-w-9 rounded-lg text-muted hover:bg-bg hover:text-area-coral">×</button>
            </span>
          </div>
          {actions && (
            <div className="border-t border-line bg-white px-3 pb-2">
              {attached.length > 0 && (
                <div className="flex items-center gap-2 pt-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--primary-soft)]" aria-hidden="true">
                    <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${Math.round((attachedDone / attached.length) * 100)}%` }} />
                  </div>
                  <span className={`text-[11px] ${attachedDone === attached.length ? "font-semibold text-[var(--success)]" : "text-muted"}`}>
                    {attachedDone}/{attached.length} actions
                  </span>
                </div>
              )}
              <div className="divide-y divide-line">
                {attached.map((a) => <ActionRow key={a.id} item={a} milestones={milestones} chunks={chunkNames(actions)} show={{ chunk: true }} />)}
              </div>
              {actionOwner && <QuickAdd owner={actionOwner} fields={{ milestone_id: m.id }} label={`Add an action to ${m.title}`} />}
              {loose.length > 0 && (
                <select aria-label={`Attach an action to ${m.title}`} value=""
                  onChange={(e) => e.target.value && void mutate(db().from("items").update({ milestone_id: m.id }).eq("id", e.target.value))}
                  className="mt-1 min-h-9 max-w-full rounded-lg border border-line bg-white px-2 text-xs text-muted outline-none">
                  <option value="">Attach an existing action…</option>
                  {loose.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
                </select>
              )}
            </div>
          )}
          </li>
          );
        })}
      </ul>
      <form onSubmit={add} className="flex gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a milestone…" aria-label="New milestone" className={field + " min-w-0 flex-1"} />
        <button className={ghost}>Add</button>
      </form>
    </section>
  );
}

const chunkNames = (items: Item[]) => [...new Set(items.map((i) => i.chunk).filter((c): c is string => !!c))];

/** When a milestone's last action gets done while the page is open, asks in a toast whether to mark it done. */
function useAskWhenReady(ready: Milestone[], tick: (id: string) => Promise<boolean>, loaded: boolean) {
  const seen = useRef<Set<string> | null>(null);
  const key = ready.map((m) => m.id).join(",");
  useEffect(() => {
    if (!loaded) return; // pass actions only once they have loaded, so a page opening never asks
    const before = seen.current;
    seen.current = new Set(ready.map((m) => m.id));
    if (!before) return; // already ready when the page opened: the button on the milestone is enough
    const fresh = ready.find((m) => !before.has(m.id));
    if (fresh) notify({ message: `All actions on ${fresh.title} are done. Mark the milestone done?`, actionLabel: "Mark done", undo: () => void tick(fresh.id) });
  }, [key, loaded]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Ticks at once; the saved value takes over when it arrives (or puts it back if the save failed). */
function DoneBox({ title, done, onChange }: { title: string; done: boolean; onChange: (done: boolean) => Promise<boolean> }) {
  const [checked, setChecked] = useState(done);
  useEffect(() => setChecked(done), [done]);
  return (
    <input type="checkbox" checked={checked} aria-label={done ? `Reopen ${title}` : `Mark ${title} done`} className="size-5 accent-accent"
      onChange={async (e) => {
        const next = e.target.checked;
        setChecked(next);
        if (!(await onChange(next))) setChecked(done);
      }} />
  );
}

const STATE_STYLE: Record<WeekState, string> = {
  "on target": "border-accent bg-accent/20",
  frozen: "border-line bg-bg [background-image:repeating-linear-gradient(45deg,transparent_0_4px,var(--line)_4px_6px)]",
  "in progress": "border-dashed border-line",
  "not reached": "border-line",
};

/** Opt-in weekly target: the last five weeks with room for an honest off week (a freeze). */
export function WeeklyRhythm({ owner }: { owner: PaceOwner }) {
  const now = today();
  const weeks = lastFiveWeeks(now);
  const completions = useCompletions(owner.goalId, weeks[0]);
  const freezes = useWeekFreezes(owner.goalId);
  const [draft, setDraft] = useState<string | null>(null);
  const target = owner.weeklyTarget;
  const setTarget = (weekly_target: number | null) =>
    mutate(db().from("goals").update({ weekly_target }).eq("id", owner.goalId));

  if (!target) return (
    <section aria-labelledby="rhythm-heading" className="space-y-2">
      <h2 id="rhythm-heading" className="text-base font-semibold tracking-tight">Weekly rhythm</h2>
      {draft === null ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm">
          <span className="text-muted">Off. Turn it on if a weekly count helps this {owner.noun}.</span>
          <button type="button" onClick={() => setDraft("3")} className={ghost}>Set a weekly target</button>
        </div>
      ) : <TargetForm value={draft} onChange={setDraft} onSave={async (n) => { if (await setTarget(n)) setDraft(null); }} onCancel={() => setDraft(null)} />}
    </section>
  );

  const frozenWeeks = freezes.map((f) => f.week_start);
  const states = weekStates(weeks, completions.map((c) => c.completed_at), target, new Set(frozenWeeks), now);
  const onTarget = states.filter((w) => w.state === "on target").length;
  const frozen = states.filter((w) => w.state === "frozen").length;
  const left = freezesLeft(frozenWeeks, now);

  return (
    <section aria-labelledby="rhythm-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="rhythm-heading" className="text-base font-semibold tracking-tight">Weekly rhythm</h2>
        {draft === null ? (
          <span className="flex items-center gap-2 text-sm">
            <span>{target} actions a week</span>
            <button type="button" onClick={() => setDraft(String(target))} className="min-h-11 px-2 font-semibold text-button">Change</button>
            <button type="button" onClick={() => void setTarget(null)} className="min-h-11 px-2 text-muted">Turn off</button>
          </span>
        ) : <TargetForm value={draft} onChange={setDraft} onSave={async (n) => { if (await setTarget(n)) setDraft(null); }} onCancel={() => setDraft(null)} />}
      </div>
      <p className="text-sm">
        {onTarget} {onTarget === 1 ? "week" : "weeks"} on target, {frozen} frozen
        <span className="text-muted"> · {left} {left === 1 ? "freeze" : "freezes"} left this month</span>
      </p>
      <ol aria-label="Last five weeks" className="grid grid-cols-5 gap-2">
        {states.map((week) => {
          const freeze = freezes.find((f) => f.week_start === week.start);
          const label = `Week of ${fmtDate(week.start)}`;
          return (
            <li key={week.start} aria-label={`${label}: ${week.state}, ${week.count} of ${target}`}
              className={`flex min-h-24 flex-col justify-between rounded-xl border p-2 text-xs ${STATE_STYLE[week.state]}`}>
              <span className="text-muted">{fmtDate(week.start)}</span>
              <span className="text-base font-semibold">{week.count}/{target}</span>
              <span className="capitalize">{week.state}</span>
              {freeze ? (
                <button type="button" onClick={() => void mutate(db().from("week_freezes").delete().eq("id", freeze.id))}
                  aria-label={`Unfreeze week of ${fmtDate(week.start)}`} className="min-h-8 text-left font-semibold text-button">Unfreeze</button>
              ) : week.state !== "on target" && canFreeze(week.start, frozenWeeks) && (
                <button type="button" onClick={() => void mutate(db().from("week_freezes").insert({ goal_id: owner.goalId, week_start: week.start }))}
                  aria-label={`Freeze week of ${fmtDate(week.start)}`} className="min-h-8 text-left font-semibold text-button">Freeze</button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function TargetForm({ value, onChange, onSave, onCancel }: {
  value: string;
  onChange: (value: string) => void;
  onSave: (n: number) => void;
  onCancel: () => void;
}) {
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= 50;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (valid) onSave(n); }} className="flex flex-wrap items-center gap-2 text-sm">
      <label className="flex items-center gap-2">
        Actions per week
        <input type="number" min={1} max={50} value={value} onChange={(e) => onChange(e.target.value)} className={small + " w-20"} autoFocus />
      </label>
      <button disabled={!valid} className={ghost}>Save target</button>
      <button type="button" onClick={onCancel} className="min-h-11 px-2 text-muted">Cancel</button>
    </form>
  );
}
