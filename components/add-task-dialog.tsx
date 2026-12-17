"use client";

// + Add task on the Tasks page: a title, a batch (Helm hints one from where similar tasks already sit), and when.

import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { Segmented } from "./ui/segmented";
import { addTasks } from "@/lib/auto-area";
import { today, weekStart } from "@/lib/dates";
import { suggestBatch } from "@/lib/tasks-view";
import { inWeek } from "@/lib/when";
import type { Item, TaskBatch } from "@/lib/types";

export type AddWhen = "today" | "week" | "date" | "none";

export function AddTaskDialog({ batches, items, initialBatch, initialWhen, initialDate, onClose }: {
  batches: TaskBatch[]; items: Item[]; initialBatch: string; initialWhen: AddWhen; initialDate?: string; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("");
  const [batchId, setBatchId] = useState(initialBatch);
  const [touched, setTouched] = useState(!!initialBatch);
  const [when, setWhen] = useState<AddWhen>(initialWhen);
  const [date, setDate] = useState(initialDate || today());
  const [remind, setRemind] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  const hint = useMemo(() => (touched || title.trim().length < 3 ? null : suggestBatch(title, items, batches)), [title, touched, items, batches]);
  const hinted = batches.find((b) => b.id === hint);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t || busy || (when === "date" && !date)) return;
    setBusy(true);
    const d = today();
    const dated: Partial<Item> = when === "today" ? { due_date: d } : when === "week" ? inWeek(weekStart(d)) : when === "date" ? { due_date: date } : {};
    // A reminder is a push at the task's date + time (the existing reminder cron), so it needs a day.
    if (remind && dated.due_date && !dated.due_window) dated.due_time = `${remind}:00`;
    const ok = await addTasks({ title: t, batch_id: batchId || null, ...dated });
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <dialog ref={ref} aria-label="Add task" onCancel={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto w-[min(94vw,28rem)] rounded-[var(--radius-panel)] bg-white p-0 text-navy backdrop:bg-[var(--navy)]/40">
      <form onSubmit={save} className="space-y-3 p-5">
        <h2 className="text-base font-semibold">Add task</h2>
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Task title" placeholder="What needs doing?"
          className="h-11 w-full rounded-[var(--radius-control)] border border-line bg-white px-3 text-base text-navy outline-none placeholder:text-muted focus:border-primary md:text-sm" />
        {hinted && (
          <p className="flex items-center gap-2 rounded-[var(--radius-control)] bg-primary-soft px-3 py-2 text-xs">
            <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
            <span>Helm suggests: <b>{hinted.name}</b></span>
            <button type="button" onClick={() => { setBatchId(hinted.id); setTouched(true); }} className="ml-auto font-semibold text-primary hover:underline">Use</button>
          </p>
        )}
        <label className="block text-xs font-medium text-muted">Batch
          <select value={batchId} onChange={(e) => { setBatchId(e.target.value); setTouched(true); }}
            className="mt-1 h-10 w-full rounded-[var(--radius-control)] border border-line bg-white px-2 text-sm text-navy">
            <option value="">Leave unbatched</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <Segmented label="When" value={when} onChange={setWhen} full options={[["today", "Today"], ["week", "This week"], ["date", "Pick date"], ["none", "No date"]] as const} />
        {when === "date" && (
          <input type="date" value={date} min={today()} onChange={(e) => setDate(e.target.value)} aria-label="Due date"
            className="h-10 w-full rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm text-navy" />
        )}
        {(when === "today" || when === "date") ? (
          <label className="flex items-center gap-3 text-xs font-medium text-muted">Remind me at
            <input type="time" value={remind} onChange={(e) => setRemind(e.target.value)} aria-label="Remind me at"
              className="h-10 flex-1 rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm text-navy" />
          </label>
        ) : (
          <p className="text-xs text-muted">Pick Today or a date to set a reminder.</p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="h-9 rounded-[var(--radius-control)] px-3 text-sm font-medium text-muted hover:bg-surface-muted">Cancel</button>
          <button type="submit" disabled={!title.trim() || busy} className="h-9 rounded-[var(--radius-control)] bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50">Add task</button>
        </div>
      </form>
    </dialog>
  );
}
