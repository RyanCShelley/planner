"use client";

// What a task row opens: the "…" menu, the Mac's calendar popover and the iPhone's schedule sheet.

import { useEffect, useRef, useState } from "react";
import { CalendarDays, MoreHorizontal, Trash2 } from "lucide-react";
import { makeOwnTask } from "@/lib/subtasks";
import { deleteTask, moveTask, quickMoves } from "@/lib/task-moves";
import type { Item } from "@/lib/types";
import { whenOf } from "@/lib/when";
import { SchedulePicker } from "./schedule-picker";

const menuItem = "flex min-h-10 w-full items-center rounded-[var(--radius-control)] px-3 text-left text-sm font-medium text-navy hover:bg-surface-muted focus-visible:bg-surface-muted";

/** The "…" on a row: quick moves, subtasks and delete. On the phone it shows only where `phone` says so. */
export function RowMenu({ item, phone = false, onAddSubtask }: { item: Item; phone?: boolean; onAddSubtask?: () => void }) {
  const [open, setOpen] = useState(false);
  const [dating, setDating] = useState(false);
  const [up, setUp] = useState(false); // Near the bottom of the screen the menu opens upward, clear of the Ask Helm bar.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);
  const pick = (action: () => void) => {
    setOpen(false);
    action();
  };
  return (
    <div ref={ref} className={`relative shrink-0 ${phone ? "" : "hidden md:block"}`}>
      <button type="button" aria-label={`Move ${item.title}`} aria-haspopup="menu" aria-expanded={open}
        onClick={(event) => { setUp(event.currentTarget.getBoundingClientRect().bottom > window.innerHeight * 0.55); setOpen((value) => !value); }}
        className={`grid place-items-center rounded-[var(--radius-control)] text-muted hover:bg-white hover:text-navy focus-visible:opacity-100 ${phone ? "h-11 w-9 md:h-9" : `size-9 ${open ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}`}>
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label={`Move ${item.title}`}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            event.preventDefault();
            const items = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
            const index = items.indexOf(document.activeElement as HTMLElement);
            items[(index + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
          }}
          className={`absolute right-0 z-30 grid w-max min-w-44 ${up ? "bottom-full mb-1" : "top-full mt-1"} rounded-[var(--radius-card)] border border-line bg-white p-1 shadow-[0_12px_32px_rgba(11,36,54,0.14)]`}>
          {quickMoves(item).map(({ label, patch }) => (
            <button key={label} type="button" role="menuitem" className={menuItem}
              onClick={() => pick(() => void moveTask(item, patch))}>{label}</button>
          ))}
          {phone && <button type="button" role="menuitem" className={menuItem} onClick={() => pick(() => setDating(true))}>Pick a date…</button>}
          <div className="my-1 border-t border-line" />
          {onAddSubtask && <button type="button" role="menuitem" className={menuItem} onClick={() => pick(onAddSubtask)}>Add a subtask</button>}
          {item.parent_id && <button type="button" role="menuitem" className={menuItem} onClick={() => pick(() => void makeOwnTask(item))}>Make it its own task</button>}
          <button type="button" role="menuitem" className={`${menuItem} gap-2 text-danger!`} onClick={() => pick(() => deleteTask(item))}>
            <Trash2 className="size-4" aria-hidden="true" />Delete
          </button>
        </div>
      )}
      {dating && <ScheduleSheet item={item} onClose={() => setDating(false)} />}
    </div>
  );
}

/** Mac: the calendar button on a row opens the schedule picker under it. */
export function SchedulePopover({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative hidden shrink-0 md:block">
      <button type="button" aria-label={`Schedule ${item.title}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((value) => !value)}
        className={`grid size-9 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-white hover:text-navy focus-visible:opacity-100 ${open ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
        <CalendarDays className="size-4" aria-hidden="true" />
      </button>
      {open && (
        <div role="dialog" aria-label={`Schedule ${item.title}`}
          className="absolute right-0 top-full z-30 mt-1 w-80 rounded-[var(--radius-card)] shadow-[0_12px_32px_rgba(11,36,54,0.14)]">
          <SchedulePicker autoFocus subtask={!!item.parent_id} value={whenOf(item)} onPick={(when) => { setOpen(false); void moveTask(item, when); }} />
        </div>
      )}
    </div>
  );
}

/** iPhone: the sheet a right swipe opens. */
export function ScheduleSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={`Schedule ${item.title}`} onCancel={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="mb-0 mt-auto w-full max-w-none rounded-t-[var(--radius-panel)] bg-white p-0 backdrop:bg-[var(--navy)]/40 md:m-auto md:max-w-sm md:rounded-[var(--radius-panel)]">
      <div className="px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        <p className="mb-1 text-xs font-medium text-muted">Schedule</p>
        <p className="mb-3 line-clamp-2 break-words text-[15px] font-semibold text-navy">{item.title}</p>
        <SchedulePicker subtask={!!item.parent_id} value={whenOf(item)} onPick={(when) => { onClose(); void moveTask(item, when); }} />
        <button type="button" onClick={onClose} className="mt-2 min-h-11 w-full text-sm font-medium text-muted">Cancel</button>
      </div>
    </dialog>
  );
}
