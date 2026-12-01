"use client";

import { useEffect, useState } from "react";
import type { Area, Block, Part } from "@/lib/types";
import { PARTS, fmtLen, partFor, toHours } from "@/lib/blocks";
import { completeItem, db, mutate, showError, useItems } from "@/lib/data";
import { moveCalendarEvent, syncSlot } from "@/lib/integrations";
import { Chip } from "./item-sheet";

const field = "w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--navy)] outline-none focus:border-[var(--primary)] focus:bg-white";
const label = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]";

const DURATIONS = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240];

export function BlockSheet({ block, areas, onClose }: { block: Block | null; areas: Area[]; onClose: () => void }) {
  const [b, setB] = useState<Block | null>(block);
  const { items } = useItems();
  const [addTaskId, setAddTaskId] = useState("");

  useEffect(() => setB(block), [block]);
  if (!b) return null;

  const set = <K extends keyof Block>(k: K, v: Block[K]) => setB({ ...b, [k]: v });
  const startHHMM = b.start_time ? b.start_time.slice(0, 5) : "";

  const slotTasks = items.filter((i) => !i.done_at && i.block_id === b.id);
  const availableTasks = items.filter((i) => !i.done_at && i.block_id !== b.id);

  async function save() {
    if (!b) return;
    const { id, name, date, part_of_day, length_min, start_time, area_id } = b;
    const part = start_time ? partFor(toHours(start_time)) : part_of_day;
    // A slot that took over a Google event keeps that event in step, so Google shows you busy at the new time.
    const before = block;
    if (b.source_event_id && start_time && before &&
        (before.date !== date || before.start_time !== start_time || before.length_min !== length_min || before.name !== name)) {
      void moveCalendarEvent(b.source_event_id, date, start_time, length_min, name.trim() || undefined).then((res) => {
        if (res === "needs_write") showError("The slot moved in Helm. To move the Google event too, open a Google event in the calendar and choose Allow editing.");
      });
    }
    const ok = await mutate(
      db()
        .from("blocks")
        .update({ name: name.trim() || "Focus Slot", date, part_of_day: part, length_min, start_time, area_id })
        .eq("id", id),
    );
    // Its busy block on Google follows the new name and time (or goes, when the slot has no time any more).
    const changed = !before || before.date !== date || before.start_time !== start_time || before.length_min !== length_min || before.name !== name;
    if (ok && changed && !b.source_event_id) void syncSlot(id);
    onClose();
  }

  async function attachTask(itemId: string) {
    if (!itemId || !b) return;
    setAddTaskId("");
    await mutate(db().from("items").update({ block_id: b.id, due_date: b.date }).eq("id", itemId));
  }

  async function detachTask(itemId: string) {
    await mutate(db().from("items").update({ block_id: null }).eq("id", itemId));
  }

  async function remove() {
    const { id, gcal_event_id } = b!;
    // Its busy block on Google goes too.
    if (await mutate(db().from("blocks").delete().eq("id", id))) void syncSlot(id, gcal_event_id);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-[var(--navy)]/35 md:items-stretch" onClick={save}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88dvh] w-full space-y-5 overflow-y-auto rounded-t-2xl bg-white p-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] shadow-2xl md:max-h-none md:w-[400px] md:rounded-none md:border-l md:border-[var(--line)]"
      >
        <div className="flex items-center justify-between gap-2">
          <input
            autoFocus
            value={b.name}
            onChange={(e) => set("name", e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save()}
            className="flex-1 bg-transparent text-lg font-semibold text-[var(--navy)] outline-none"
            aria-label="Block name"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md px-2 py-1 text-xs text-[var(--muted)] hover:bg-[var(--primary-soft)] hover:text-[var(--navy)]"
          >
            ✕
          </button>
        </div>

        {!b.source_event_id && b.gcal_event_id && (
          <p className="text-xs text-[var(--muted)]">On your Google Calendar as busy. Moving, renaming or deleting this slot updates it there.</p>
        )}
        {b.source_event_id && (
          <p className="rounded-lg bg-[var(--primary-soft)] px-3 py-2 text-xs text-[var(--navy)]">
            Took over a Google Calendar event, so you see it once. Changing this slot&apos;s day, time or name updates the event on Google (when it&apos;s yours to edit). Deleting the slot leaves the event on Google and shows it in Helm again.
          </p>
        )}

        <div>
          <span className={label}>Area</span>
          <div className="flex flex-wrap gap-1.5">
            <Chip on={!b.area_id} onClick={() => set("area_id", null)}>
              None
            </Chip>
            {areas.map((a) => (
              <Chip key={a.id} on={b.area_id === a.id} color={a.color} onClick={() => set("area_id", a.id)}>
                {a.name}
              </Chip>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label>
            <span className={label}>Day</span>
            <input type="date" value={b.date} onChange={(e) => e.target.value && set("date", e.target.value)} className={field} />
          </label>
          <label>
            <span className={label}>Start time</span>
            <input
              type="time"
              step={900}
              value={startHHMM}
              onChange={(e) => set("start_time", e.target.value ? `${e.target.value}:00` : null)}
              className={field}
            />
          </label>
          <label>
            <span className={label}>Length</span>
            <select value={b.length_min} onChange={(e) => set("length_min", Number(e.target.value))} className={field}>
              {!DURATIONS.includes(b.length_min) && <option value={b.length_min}>{fmtLen(b.length_min)}</option>}
              {DURATIONS.map((m) => (
                <option key={m} value={m}>
                  {fmtLen(m)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={label}>Part of day</span>
            <select
              value={b.part_of_day}
              disabled={!!b.start_time}
              onChange={(e) => set("part_of_day", e.target.value as Part)}
              className={field + " disabled:opacity-45"}
            >
              {PARTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label === "Afternoon" ? "Midday" : p.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Tasks Attached to This Slot */}
        <div className="space-y-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              Tasks in Slot ({slotTasks.length})
            </span>
          </div>
          {slotTasks.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">No tasks attached yet.</p>
          ) : (
            <div className="space-y-1.5">
              {slotTasks.map((t) => (
                <div key={t.id} className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-2 text-xs">
                  <input
                    type="checkbox"
                    onChange={() => completeItem(t.id)}
                    className="size-3.5 cursor-pointer accent-[var(--primary)]"
                  />
                  <span className="flex-1 truncate text-[var(--text)]">{t.title}</span>
                  <button
                    type="button"
                    onClick={() => detachTask(t.id)}
                    title="Remove from slot"
                    className="text-[var(--muted)] hover:text-[var(--danger)]"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          {availableTasks.length > 0 && (
            <select
              value={addTaskId}
              onChange={(e) => attachTask(e.target.value)}
              className="w-full rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-xs text-[var(--navy)] outline-none focus:border-[var(--primary)]"
            >
              <option value="">+ Attach an open task to this slot…</option>
              {availableTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-[var(--line)] pt-4">
          <button
            type="button"
            onClick={save}
            className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--primary-hover)]"
          >
            Save Slot
          </button>
          <button
            type="button"
            onClick={remove}
            className="ml-auto rounded-lg px-3 py-2 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)]"
          >
            Delete Slot
          </button>
        </div>
      </div>
    </div>
  );
}
