"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import type { Area, Item, Repeat } from "@/lib/types";
import { REPEATS, WD } from "@/lib/repeat";
import { completeItem, convertItemToNote, db, mutate, undoItemCompletion, useBlocks, useGoals, useProjects } from "@/lib/data";
import { addDays, dayLabel, today } from "@/lib/dates";
import { fmtLen, PARTS } from "@/lib/blocks";
import { TaskWhen } from "./task-when";
import { RichText } from "./rich-text";
import { useMobileDialog } from "./use-mobile-dialog";
import { AreaBadge } from "./area-badge";

const field = "min-h-11 min-w-0 w-full rounded-lg border border-line bg-bg px-3 py-2 text-base outline-none focus:border-accent";
const label = "mb-1 block text-sm text-muted";

export function ItemSheet({ item, areas, onClose, onSuggest }: {
  item: Item | null;
  areas: Area[];
  onClose: () => void;
  onSuggest?: (item: Item) => void;
}) {
  return item ? <TaskEditor key={item.id} item={item} areas={areas} onClose={onClose} onSuggest={onSuggest} /> : null;
}

function TaskEditor({ item, areas, onClose, onSuggest }: {
  item: Item;
  areas: Area[];
  onClose: () => void;
  onSuggest?: (item: Item) => void;
}) {
  const [d, setD] = useState(item);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const busyClose = useRef(false);
  busyClose.current = busy;
  const { ref, error } = useMobileDialog(true, { panel: "card", onClose: () => { if (!busyClose.current) onClose(); } });
  const headingId = useId();
  const { projects } = useProjects();

  const set = <K extends keyof Item>(key: K, value: Item[K]) => setD((draft) => ({ ...draft, [key]: value }));
  const title = d.title.trim() || "Untitled";

  async function persist() {
    const { notes, area_id, goal_id, project_id, due_date, due_time, repeat, repeat_days, must, block_id, est_min } = d;
    return mutate(db().from("items").update({
      title, notes, area_id, goal_id, project_id, due_date, due_time, repeat,
      repeat_days: repeat === "days" ? repeat_days : null,
      must, block_id, est_min: est_min ?? null,
    }).eq("id", d.id));
  }

  async function run(action: () => Promise<boolean>) {
    if (busy) return;
    setBusy(true);
    try {
      if (await action()) onClose();
    } finally {
      setBusy(false);
    }
  }

  async function toggleComplete() {
    if (d.done_at) return run(() => undoItemCompletion(d.id));
    return run(async () => {
      if (!(await persist())) return false;
      return completeItem(d.id).then(() => true, () => false);
    });
  }

  const toggleDay = (n: number) => {
    const days = new Set(d.repeat_days ?? []);
    if (days.has(n)) days.delete(n);
    else days.add(n);
    set("repeat_days", [...days].sort());
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      className="fixed inset-x-0 bottom-[var(--sheet-bottom,0px)] top-auto m-0 max-h-[var(--sheet-height,90dvh)] w-full max-w-none flex-col overflow-hidden rounded-t-2xl bg-surface p-0 text-text shadow-2xl backdrop:bg-black/40 open:flex md:z-40 md:bottom-auto md:left-auto md:right-6 md:top-20 md:max-h-[calc(100dvh-7rem)] md:w-[28rem] md:rounded-2xl md:border md:border-line md:shadow-2xl"
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-1.5">
        <h2 id={headingId} className="font-semibold">Task</h2>
        <button type="button" aria-label="Close task" disabled={busy} className="min-h-11 min-w-11 rounded-lg text-xl hover:bg-bg" onClick={onClose}>×</button>
      </header>
      <form onSubmit={(event) => { event.preventDefault(); void run(persist); }} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4">
          <div className="flex items-center gap-2">
            <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
              <input type="checkbox" aria-label={d.done_at ? "Reopen task" : "Mark complete"} checked={!!d.done_at} disabled={busy}
                className="size-5 accent-accent" onChange={() => void toggleComplete()} />
            </label>
            <input value={d.title} onChange={(e) => set("title", e.target.value)} aria-label="Title" className={field + " font-semibold"} />
          </div>
          {areas.find((area) => area.id === d.area_id) && (
            <p className="-mt-1 pl-12"><AreaBadge area={areas.find((area) => area.id === d.area_id)!} /></p>
          )}
          <GoalSection item={d} areas={areas} onChange={(goal_id, project_id, area_id) => setD((draft) => ({ ...draft, goal_id, project_id, area_id }))} />
          <details className="rounded-xl border border-line" open={!!item.notes || undefined}>
            <summary className="min-h-11 cursor-pointer px-3 py-2.5 text-sm font-medium">Notes</summary>
            <div className="border-t border-line p-3">
              <RichText value={d.notes ?? ""} onChange={(notes) => set("notes", notes || null)} label="Task notes" placeholder="Add notes…" />
            </div>
          </details>
          <TaskWhen date={d.due_date} time={d.due_time} onChange={(due_date, due_time) => setD((draft) => ({
            ...draft, due_date, due_time, block_id: due_date !== draft.due_date ? null : draft.block_id,
          }))} />
          <details className="rounded-xl border border-line">
            <summary className="min-h-11 cursor-pointer px-3 py-2.5 text-sm font-medium">Details</summary>
            <div className="space-y-3 border-t border-line px-3 py-3">
              <label className="block">
                <span className={label}>Area</span>
                <select value={d.area_id ?? ""} onChange={(e) => set("area_id", e.target.value || null)} className={field}>
                  <option value="">No area</option>
                  {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className={label}>Project</span>
                <select value={d.project_id ?? ""} onChange={(e) => {
                  const project = projects.find((candidate) => candidate.id === e.target.value);
                  setD((draft) => ({ ...draft, project_id: project?.id ?? null, goal_id: null, area_id: project?.area_id ?? draft.area_id }));
                }} className={field}>
                  <option value="">No project</option>
                  {projects.filter((project) => project.status !== "done" || project.id === d.project_id).map((project) => (
                    <option key={project.id} value={project.id}>{project.title}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={label}>Estimate</span>
                <select value={d.est_min ?? ""} onChange={(e) => set("est_min", e.target.value ? Number(e.target.value) : null)} className={field}>
                  <option value="">No estimate</option>
                  {[...new Set([15, 30, 45, 60, 90, 120, 180, ...(d.est_min ? [d.est_min] : [])])].sort((a,b) => a-b).map((minutes) => (
                    <option key={minutes} value={minutes}>{fmtLen(minutes)}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className={label}>Repeats</span>
                <select value={d.repeat} onChange={(e) => set("repeat", e.target.value as Repeat)} className={field}>
                  {REPEATS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                </select>
              </label>
              {d.repeat === "days" && (
                <div className="flex flex-wrap gap-1">
                  {WD.map((day, index) => <Chip key={day} on={!!d.repeat_days?.includes(index)} onClick={() => toggleDay(index)}>{day}</Chip>)}
                </div>
              )}
              <BlockPicker value={d.block_id} date={d.due_date} onChange={(block_id, date) => setD({ ...d, block_id, due_date: date ?? d.due_date })} />
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={d.must} onChange={(e) => set("must", e.target.checked)} className="size-5 accent-accent" />
                Must do
              </label>
            </div>
          </details>
          <details>
            <summary className="min-h-11 cursor-pointer px-3 py-2.5 text-sm font-medium">More actions</summary>
            <div className="flex flex-wrap gap-2">
              {onSuggest && (
                <button type="button" disabled={busy} className="min-h-11 px-3 text-sm" onClick={() => void run(async () => {
                  if (!(await persist())) return false;
                  onSuggest({ ...d, title });
                  return true;
                })}>Ask Helm to organize</button>
              )}
              {!d.done_at && (
                <button type="button" disabled={busy} className="min-h-11 px-3 text-sm"
                  onClick={() => void run(() => convertItemToNote(d.id, title, d.notes, d.area_id))}>Convert to note</button>
              )}
              <button type="button" disabled={busy} className="min-h-11 px-3 text-sm text-area-coral" onClick={() => setConfirmDelete(true)}>
                Delete task
              </button>
            </div>
            {confirmDelete && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Delete this task permanently?</span>
                <button type="button" className="min-h-11 px-3" onClick={() => setConfirmDelete(false)}>Cancel</button>
                <button type="button" disabled={busy} className="min-h-11 px-3 text-area-coral"
                  onClick={() => void run(() => mutate(db().from("items").delete().eq("id", d.id)))}>Delete</button>
              </div>
            )}
          </details>
        </div>
        <footer className="shrink-0 border-t border-line bg-surface px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
          {error && <p role="alert" className="mb-2 text-sm text-area-coral">{error}</p>}
          <button type="submit" disabled={busy} className="min-h-11 w-full rounded-xl bg-button px-4 text-sm font-semibold text-white disabled:opacity-50">Save</button>
        </footer>
      </form>
    </dialog>
  );
}

export function Chip({ on, color, onClick, children }: { on: boolean; color?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-11 rounded-full border px-3 text-xs transition ${on ? "border-accent text-text" : "border-line text-muted/60 hover:text-text"}`}
      style={on && color ? { borderColor: `var(--area-${color})` } : undefined}
    >
      {children}
    </button>
  );
}

// Put an action into a block without dragging (the way to schedule on iPhone).
function BlockPicker({ value, date, onChange }: { value: string | null; date: string | null; onChange: (id: string | null, date?: string) => void }) {
  const from = date && date < today() ? date : today();
  const until = date && date > addDays(today(), 13) ? date : addDays(today(), 13);
  const { blocks } = useBlocks(from, until);
  const order = (p: string) => PARTS.findIndex((x) => x.id === p);
  const sorted = [...blocks].sort((a, b) => a.date.localeCompare(b.date) || order(a.part_of_day) - order(b.part_of_day));
  return (
    <label className="block">
      <span className={label}>Focus Slot</span>
      <select value={value ?? ""} onChange={(e) => {
        const block = sorted.find((candidate) => candidate.id === e.target.value);
        onChange(block?.id ?? null, block?.date);
      }} className={field}>
        <option value="">No Focus Slot</option>
        {value && !sorted.some((block) => block.id === value) && <option value={value}>Current Focus Slot</option>}
        {sorted.map((b) => (
          <option key={b.id} value={b.id}>
            {dayLabel(b.date)} · {PARTS.find((p) => p.id === b.part_of_day)?.label} · {b.name}
          </option>
        ))}
      </select>
    </label>
  );
}

type GoalChange = (goal: string | null, project: string | null, area: string | null) => void;

/** Why this task matters: the goal it serves and that goal's purpose, or a way to link one. */
function GoalSection({ item, areas, onChange }: { item: Item; areas: Area[]; onChange: GoalChange }) {
  const { goals } = useGoals();
  const [picking, setPicking] = useState(false);
  const goal = goals.find((candidate) => candidate.id === item.goal_id);
  const goalArea = goal && areas.find((area) => area.id === goal.area_id);
  return (
    <section aria-label="Goal" className="rounded-xl border border-line px-3 py-2.5">
      {goal ? (
        <div className="flex items-start gap-2">
          <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full"
            style={{ backgroundColor: goalArea ? `var(--area-${goalArea.color})` : "var(--muted)" }} />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">Toward goal</p>
            <Link href={`/goals/${goal.id}`} className="break-words text-sm font-semibold hover:underline">{goal.goal}</Link>
            {goal.purpose && <p className="mt-1 whitespace-pre-line break-words text-sm text-muted"><span className="sr-only">Purpose: </span>{goal.purpose}</p>}
          </div>
          {!picking && (
            <button type="button" onClick={() => setPicking(true)} className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-button hover:bg-bg">Change</button>
          )}
        </div>
      ) : !picking && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-muted">No goal linked</p>
          <button type="button" onClick={() => setPicking(true)} className="min-h-11 shrink-0 rounded-lg px-2 text-sm font-semibold text-button hover:bg-bg">Link goal</button>
        </div>
      )}
      {picking && <div className={goal ? "mt-2" : ""}><GoalPicker item={item} onChange={onChange} /></div>}
    </section>
  );
}

// Which goal's action plan this belongs to. Picking one also sets its area and project.
function GoalPicker({ item, onChange }: { item: Item; onChange: GoalChange }) {
  const { goals } = useGoals();
  const list = goals.filter((g) => g.status === "active" || g.id === item.goal_id);
  return (
    <label className="block">
      <span className={label}>Goal</span>
      <select
        autoFocus
        value={item.goal_id ?? ""}
        onChange={(e) => {
          const g = goals.find((x) => x.id === e.target.value);
          onChange(g?.id ?? null, g ? g.project_id : item.project_id, g ? g.area_id : item.area_id);
        }}
        className={field}
      >
        <option value="">No goal</option>
        {list.map((g) => (
          <option key={g.id} value={g.id}>
            {g.goal}
          </option>
        ))}
      </select>
    </label>
  );
}
