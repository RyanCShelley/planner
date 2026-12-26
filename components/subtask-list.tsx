"use client";

import { useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { completeItem, undoItemCompletion } from "@/lib/data";
import { dayLabel, today } from "@/lib/dates";
import { addSubtask } from "@/lib/subtasks";
import type { Item } from "@/lib/types";
import { windowLabel } from "@/lib/when";
import { RowMenu } from "./task-menu";

/** Whether a row shows its subtasks, and whether the "Add a subtask" field is open under them. */
export function useUnfold(initially: boolean) {
  const [chosen, setOpen] = useState<boolean | null>(null);
  const [adding, setAdding] = useState(false);
  return { open: chosen ?? initially, setOpen, adding, setAdding };
}

/** "1 of 3 subtasks", which folds and unfolds them. */
export function SubtaskCount({ subtasks, open, onToggle, title }: { subtasks: Item[]; open: boolean; onToggle: () => void; title: string }) {
  const done = subtasks.filter((s) => s.done_at).length;
  return (
    <button type="button" aria-expanded={open} aria-label={`${done} of ${subtasks.length} subtasks done for ${title}`} onClick={onToggle}
      className="-ml-1 inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-1 text-xs font-semibold text-primary hover:bg-primary-soft">
      {done} of {subtasks.length} subtask{subtasks.length === 1 ? "" : "s"}
      <ChevronDown className={`size-3.5 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
    </button>
  );
}

function SubtaskRow({ sub, onOpen, menu }: { sub: Item; onOpen: (i: Item) => void; menu: boolean }) {
  const [busy, setBusy] = useState(false);
  const late = !sub.done_at && !!sub.due_date && sub.due_date < today();
  async function toggle() {
    setBusy(true);
    await (sub.done_at ? undoItemCompletion(sub.id) : completeItem(sub.id)).catch(() => {}); // The data layer shows the error.
    setBusy(false);
  }
  return (
    <li className="flex min-h-10 items-center gap-1">
      <label className="grid size-10 shrink-0 cursor-pointer place-items-center">
        <input type="checkbox" checked={busy ? !sub.done_at : !!sub.done_at} disabled={busy} onChange={() => void toggle()}
          aria-label={sub.done_at ? `Reopen ${sub.title}` : `Mark ${sub.title} complete`} className="task-circle" style={{ width: 17, height: 17 }} />
      </label>
      <button type="button" onClick={() => onOpen(sub)} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 py-1.5 text-left">
        <span className={`min-w-0 break-words text-sm leading-snug ${sub.done_at ? "text-muted line-through" : "text-navy"}`}>{sub.title}</span>
        {sub.due_date && !sub.done_at && (
          <span className={`shrink-0 text-xs ${late ? "font-semibold text-danger" : "text-muted"}`}>{late && "Late · "}{sub.due_window ? windowLabel(sub.due_window, sub.due_date) : dayLabel(sub.due_date)}</span>
        )}
      </button>
      {menu && !sub.done_at && <RowMenu item={sub} phone />}
    </li>
  );
}

/** A task's subtasks with their own circles, and a field to add more. `menu` is off inside the task card. */
export function SubtaskList({ main, subtasks, onOpen, adding, onAdding, menu = true }: {
  main: Item; subtasks: Item[]; onOpen: (i: Item) => void; adding: boolean; onAdding: (on: boolean) => void; menu?: boolean;
}) {
  const [title, setTitle] = useState("");
  const input = useRef<HTMLInputElement>(null);
  async function add() {
    const text = title.trim();
    if (!text) return onAdding(false);
    setTitle("");
    input.current?.focus();
    if (!(await addSubtask(main.id, text))) setTitle((now) => now || text);
  }
  return (
    <div className={menu ? "pb-1.5 pl-9 md:pl-10" : ""}>
      <ul aria-label={`Subtasks of ${main.title}`} className="empty:hidden">
        {subtasks.map((s) => <SubtaskRow key={s.id} sub={s} onOpen={onOpen} menu={menu} />)}
      </ul>
      {/* Not a form: the task card around it is one, and Enter here must not save and close the card. */}
      {!main.done_at && (adding ? (
        <div className="flex items-center gap-2 py-1 pl-2.5 pr-1">
          <input ref={input} autoFocus value={title} maxLength={500} onChange={(e) => setTitle(e.target.value)} aria-label={`New subtask of ${main.title}`} placeholder="Add a subtask"
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); void add(); }
              if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setTitle(""); onAdding(false); }
            }}
            className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-base text-navy outline-none focus:border-primary md:text-sm" />
          <button type="button" onClick={() => void add()} className="h-10 shrink-0 rounded-xl bg-primary px-3 text-sm font-semibold text-white">{title.trim() ? "Add" : "Done"}</button>
        </div>
      ) : (
        <button type="button" onClick={() => onAdding(true)} className="inline-flex min-h-10 items-center gap-1.5 px-2.5 text-[13px] font-semibold text-primary">
          <Plus className="size-4" aria-hidden="true" />Add a subtask
        </button>
      ))}
    </div>
  );
}
