"use client";

import { useEffect, useState } from "react";
import { fmtTime, toHours } from "./blocks";
import { changed, db, mutate, showError } from "./data";
import { addDays, dayLabel, nextMonday, today } from "./dates";
import { setPendingDelete } from "./pending-deletes";
import type { Item } from "./types";
import { windowLabel } from "./when";

/**
 * Moving tasks around by drag (Mac), swipe or the row menu: every move can be undone from the toast,
 * and a delete waits for the toast to close before it reaches the database.
 */

export type TaskPatch = Partial<Pick<Item, "due_date" | "due_time" | "block_id" | "area_id" | "someday" | "due_window">>;

// --- Action toast ("Moved to Inbox · Undo") ---------------------------------------------------------

export const ACTION_TOAST = "planner:action-toast";
export type ActionToast = { message: string; undo?: () => void; onExpire?: () => void };
export const notify = (toast: ActionToast) => window.dispatchEvent(new CustomEvent<ActionToast>(ACTION_TOAST, { detail: toast }));

// --- Moves ---------------------------------------------------------------------------------------------

export const INBOX: TaskPatch = { due_date: null, due_time: null, block_id: null, someday: false };
export const SOMEDAY: TaskPatch = { due_date: null, due_time: null, block_id: null, someday: true };

/** In the Inbox: open, with no day, no block, and not parked in Someday / Maybe. */
export const isInbox = (i: Item) => !i.done_at && !i.due_date && !i.block_id && !i.someday;
/** Parked in Someday / Maybe (scheduling it brings it back into play). */
export const isSomeday = (i: Item) => !i.done_at && !i.due_date && !i.block_id && !!i.someday;
export const onDay = (date: string): TaskPatch => ({ due_date: date, due_time: null, block_id: null });
export const atTime = (date: string, hhmm: string): TaskPatch => ({ due_date: date, due_time: `${hhmm}:00`, block_id: null });

/** "Wed, Dec 2 at 2:30pm", "Today", "Inbox". */
export function describe(patch: TaskPatch) {
  if ("due_date" in patch && !patch.due_date && !patch.block_id) return patch.someday ? "Someday / Maybe" : "Inbox";
  if (!patch.due_date) return "";
  if (patch.due_window) return windowLabel(patch.due_window, patch.due_date);
  const day = dayLabel(patch.due_date);
  return patch.due_time ? `${day} at ${fmtTime(toHours(patch.due_time))}` : day;
}

const sameTime = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").slice(0, 5) === (b ?? "").slice(0, 5);

/** Apply a move, then offer Undo. Returns false when the write failed. */
export async function moveTask(item: Item, patch: TaskPatch, message = `Moved to ${describe(patch)}`) {
  const keys = Object.keys(patch) as (keyof TaskPatch)[];
  const unchanged = keys.every((key) => key === "due_time" ? sameTime(item[key], patch[key]) : (item[key] ?? null) === (patch[key] ?? null));
  if (unchanged) return true;
  const before = Object.fromEntries(keys.map((key) => [key, item[key] ?? null])) as TaskPatch;
  const ok = await mutate(db().from("items").update(patch).eq("id", item.id));
  if (ok) notify({ message, undo: () => void mutate(db().from("items").update(before).eq("id", item.id)) });
  return ok;
}

/** The quick choices offered by the swipe sheet and the row menu. */
export function quickMoves(item: Item): { label: string; patch: TaskPatch }[] {
  const t = today();
  return [
    { label: "Today", patch: onDay(t) },
    { label: "Tomorrow", patch: onDay(addDays(t, 1)) },
    { label: "Next week", patch: onDay(nextMonday(t)) },
    ...(item.due_date || item.block_id || item.someday ? [{ label: "Back to Inbox", patch: INBOX }] : []),
    ...(isSomeday(item) ? [] : [{ label: "Someday / Maybe", patch: SOMEDAY }]),
  ];
}

// --- Delete with Undo ----------------------------------------------------------------------------------

export function deleteTask(item: Item) {
  setPendingDelete(item.id, true);
  let settled = false;
  notify({
    message: "Task deleted",
    undo: () => {
      settled = true;
      setPendingDelete(item.id, false);
    },
    onExpire: () => {
      if (settled) return;
      settled = true;
      void db().from("items").delete().eq("id", item.id).then(({ error }) => {
        // On success the id stays hidden; the row is gone after the next reload anyway.
        if (error) {
          showError(error.message);
          setPendingDelete(item.id, false);
        }
        changed();
      });
    },
  });
}

// --- Drag and drop (Mac) -------------------------------------------------------------------------------

export const TASK_MIME = "application/x-helm-task";
let dragged: Item | null = null;
let draggedFrom: Element | null = null;

/** Props for a draggable task (row or calendar chip). */
export function taskDragProps(item: Item, enabled = true) {
  if (!enabled) return {};
  return {
    draggable: true,
    onDragStart: (event: React.DragEvent) => {
      dragged = item;
      draggedFrom = event.currentTarget;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(TASK_MIME, item.id);
      event.dataTransfer.setData("text/plain", item.title);
      document.body.dataset.taskDrag = "true";
    },
    onDragEnd: () => {
      dragged = null;
      draggedFrom = null;
      delete document.body.dataset.taskDrag;
    },
  };
}

const isTaskDrag = (event: React.DragEvent) => event.dataTransfer.types.includes(TASK_MIME);

/** Drop handlers (no state) for an element that accepts dragged tasks. */
export function taskDropHandlers(on: {
  drop: (item: Item, event: React.DragEvent) => void;
  over?: (event: React.DragEvent) => void;
  leave?: () => void;
  /** Lists: a task dropped back on the list it came from stays as it is. */
  ignoreOwn?: boolean;
}) {
  const own = (event: React.DragEvent) => !!on.ignoreOwn && !!draggedFrom && event.currentTarget.contains(draggedFrom);
  return {
    onDragOver: (event: React.DragEvent) => {
      if (!isTaskDrag(event) || own(event)) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "move";
      on.over?.(event);
    },
    onDragLeave: (event: React.DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) on.leave?.();
    },
    onDrop: (event: React.DragEvent) => {
      if (!isTaskDrag(event) || own(event)) return;
      event.preventDefault();
      event.stopPropagation();
      on.leave?.();
      const item = dragged;
      dragged = null;
      draggedFrom = null;
      delete document.body.dataset.taskDrag;
      if (item) on.drop(item, event);
    },
  };
}

/** Makes an element accept dropped tasks; `over` is true while a task hovers it, for highlighting. */
export function useTaskDrop(onDrop: (item: Item, event: React.DragEvent) => void, { ignoreOwn = false } = {}) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!over) return;
    const clear = () => setOver(false);
    window.addEventListener("dragend", clear);
    window.addEventListener("drop", clear);
    return () => {
      window.removeEventListener("dragend", clear);
      window.removeEventListener("drop", clear);
    };
  }, [over]);
  return {
    over,
    props: {
      "data-drop-over": over ? "true" : undefined,
      ...taskDropHandlers({ drop: onDrop, over: () => setOver(true), leave: () => setOver(false), ignoreOwn }),
    },
  };
}
