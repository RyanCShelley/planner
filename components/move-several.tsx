"use client";

// Today: select several tasks and move them in one go (Loom, 2026-12-07: "a lot of these tasks I want to move to
// another day"). One Undo puts them all back.
import { useState } from "react";
import { X } from "lucide-react";
import { addDays, nextMonday, today } from "@/lib/dates";
import { INBOX, moveTasks, onDay, SOMEDAY, type TaskPatch } from "@/lib/task-moves";
import type { Item } from "@/lib/types";
import { INBOX_WHEN } from "@/lib/when";
import { SchedulePicker } from "./schedule-picker";

export function MoveSeveralBar({ picked, all, onSelectAll, onDone }: {
  picked: Item[];
  /** Every task that can be selected on the page, for "Select all". */
  all: Item[];
  onSelectAll: () => void;
  onDone: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const t = today();
  async function move(patch: TaskPatch) {
    setPicking(false);
    if (await moveTasks(picked, patch)) onDone();
  }
  const none = picked.length === 0;
  return (
    <div role="toolbar" aria-label="Move selected tasks"
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-30 mx-auto max-w-2xl rounded-2xl bg-navy p-2 text-white shadow-2xl md:inset-x-6 md:bottom-6">
      {picking && (
        <div role="dialog" aria-label="Move selected tasks to" className="mb-2 rounded-[var(--radius-card)] text-navy">
          <SchedulePicker autoFocus value={INBOX_WHEN} onPick={(when) => void move(when)} />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <span className="px-2 text-sm font-semibold" aria-live="polite">{picked.length} selected</span>
        {picked.length < all.length && <Bar onClick={onSelectAll}>All</Bar>}
        <Bar primary disabled={none} onClick={() => void move(onDay(addDays(t, 1)))}>Tomorrow</Bar>
        <Bar disabled={none} onClick={() => void move(onDay(nextMonday(t)))}>Next week</Bar>
        <Bar disabled={none} onClick={() => setPicking((open) => !open)}>Pick a day…</Bar>
        <Bar disabled={none} onClick={() => void move(SOMEDAY)}>Someday</Bar>
        <Bar disabled={none} onClick={() => void move(INBOX)}>No date</Bar>
        <button type="button" aria-label="Stop selecting" onClick={onDone} className="grid size-9 place-items-center rounded-lg text-white/70 hover:text-white">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

function Bar({ children, onClick, primary, disabled }: { children: React.ReactNode; onClick: () => void; primary?: boolean; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`h-9 rounded-lg px-3 text-[13px] font-semibold disabled:opacity-40 ${primary ? "bg-primary text-white" : "border border-white/15 bg-white/10 text-white hover:bg-white/20"}`}>
      {children}
    </button>
  );
}
