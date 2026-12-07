"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fmtTime, toHours } from "./blocks";
import { changed, db, mutate, showError } from "./data";
import { addDays, dayLabel, nextMonday, today } from "./dates";
import { setPendingDelete } from "./pending-deletes";
import { removeItemFiles } from "./attachments";
import type { Item } from "./types";
import { windowLabel } from "./when";

/**
 * Moving tasks around by drag (Mac), swipe or the row menu: every move can be undone from the toast,
 * and a delete waits for the toast to close before it reaches the database.
 */

export type TaskPatch = Partial<Pick<Item, "due_date" | "due_time" | "block_id" | "area_id" | "someday" | "due_window">>;

// --- Action toast ("Moved to Inbox · Undo") ---------------------------------------------------------

export const ACTION_TOAST = "planner:action-toast";
export type ActionToast = {
  message: string;
  undo?: () => void;
  /** Renames the undo button when it does something else ("Mark done"). */
  actionLabel?: string;
  onExpire?: () => void;
  /** A "Change" button that opens these choices in the toast (e.g. the areas Helm could have picked). */
  choices?: { label: string; pick: () => void }[];
};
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
      void removeItemFiles(item.id).then(() => db().from("items").delete().eq("id", item.id)).then(({ error }) => {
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

/**
 * A "slot seed": an area or project chip dragged onto the calendar to make a time slot (Weekly Review).
 * It travels the same drag paths as a task, as a stand-in task whose id starts "seed:"; only drop targets
 * that opt in with `seeds` take it.
 */
export type SlotSeed = { name: string; area_id: string | null; project_id: string | null };
const seeds = new WeakMap<Item, SlotSeed>();
export function seedItem(seed: SlotSeed): Item {
  const item = { id: `seed:${seed.project_id ?? seed.area_id ?? seed.name}`, title: seed.name, area_id: seed.area_id, project_id: seed.project_id } as Item;
  seeds.set(item, seed);
  return item;
}
export const seedOf = (item: Item | null | undefined) => (item ? seeds.get(item) ?? null : null);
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

/** Where a task was dropped: the element under the pointer (a mouse drop event, or the finger's spot on touch). */
export type DropAt = { target: EventTarget | null; x?: number; y?: number };
type DropFn = (item: Item, at: DropAt) => void;
/** Lists: a task dragged from inside the list and dropped back on it stays as it is (true, or per task). */
type IgnoreOwn = boolean | ((item: Item) => boolean);
const ignores = (ignoreOwn: IgnoreOwn | undefined, item: Item | null) =>
  !!item && (typeof ignoreOwn === "function" ? ignoreOwn(item) : !!ignoreOwn);

/** Drop handlers (no state) for an element that accepts dragged tasks. */
export function taskDropHandlers(on: {
  drop: (item: Item, event: React.DragEvent) => void;
  over?: (event: React.DragEvent) => void;
  leave?: () => void;
  ignoreOwn?: IgnoreOwn;
  /** Also take slot seeds (area/project chips); other targets let them pass. */
  seeds?: boolean;
}) {
  const own = (event: React.DragEvent) =>
    (!on.seeds && !!seedOf(dragged)) || (ignores(on.ignoreOwn, dragged) && !!draggedFrom && event.currentTarget.contains(draggedFrom));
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

/**
 * Makes an element accept dropped tasks; `over` is true while a task hovers it, for highlighting.
 * With `touch`, it also takes tasks dragged by a long press on a touch screen (see startTouchDrag).
 */
export function useTaskDrop(onDrop: DropFn, { ignoreOwn = false, touch = false }: { ignoreOwn?: IgnoreOwn; touch?: boolean } = {}) {
  const [over, setOver] = useState(false);
  const latest = useRef({ onDrop, ignoreOwn });
  latest.current = { onDrop, ignoreOwn };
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
  const ref = useTouchTarget((item, at) => latest.current.onDrop(item, at), { ignores: (item) => ignores(latest.current.ignoreOwn, item), setOver });
  return {
    over,
    props: {
      "data-drop-over": over ? "true" : undefined,
      ...(touch ? { ref } : {}),
      ...taskDropHandlers({ drop: onDrop, over: () => setOver(true), leave: () => setOver(false), ignoreOwn }),
    },
  };
}

// --- Drag and drop (touch: long press, then drag) ----------------------------------------------------

type TouchTarget = { drop: DropFn; ignores: (item: Item) => boolean; setOver: (over: boolean) => void; move?: (at: DropAt) => void };

/**
 * A ref that makes an element take tasks dragged by touch. `move` hears where the finger is while it
 * carries a task over the element (for a time hint); handlers may change between renders.
 */
export function useTouchTarget(onDrop: DropFn, opts: { ignores?: (item: Item) => boolean; setOver?: (over: boolean) => void; move?: (at: DropAt) => void; seeds?: boolean } = {}) {
  const latest = useRef({ onDrop, opts });
  latest.current = { onDrop, opts };
  return useCallback((el: HTMLElement | null) => {
    if (!el) return;
    touchTargets.set(el, {
      drop: (item, at) => latest.current.onDrop(item, at),
      ignores: (item) => (!latest.current.opts.seeds && !!seedOf(item)) || (latest.current.opts.ignores?.(item) ?? false),
      setOver: (over) => latest.current.opts.setOver?.(over),
      move: (at) => latest.current.opts.move?.(at),
    });
    return () => void touchTargets.delete(el);
  }, []);
}
const touchTargets = new Map<Element, TouchTarget>();

/** True when this page has somewhere to drop a task by touch, so a long press should start a drag. */
export const touchDragAvailable = () => touchTargets.size > 0;

/** The innermost drop target under a point, skipping a list the task came from when that list ignores it. */
function touchTargetAt(x: number, y: number, item: Item, from: Element) {
  for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) {
    const target = touchTargets.get(el);
    if (target && !(target.ignores(item) && (el.contains(from) || !!seedOf(item)))) return { el, target, under: document.elementFromPoint(x, y) };
  }
  return null;
}

/** The nearest ancestor that scrolls vertically, else the page. */
function scroller(el: Element): Element {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === "auto" || overflowY === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement ?? document.documentElement;
}

/**
 * Touch: after a long press, the task follows the finger as a small card; lifting it over a drop target
 * drops it there, anywhere else cancels. Page scrolling is held while dragging, and the page scrolls
 * when the finger nears the top or bottom edge.
 */
export function startTouchDrag(item: Item, from: HTMLElement, x: number, y: number) {
  const ghost = document.createElement("div");
  ghost.setAttribute("aria-hidden", "true");
  ghost.dataset.touchGhost = "true";
  ghost.textContent = item.title;
  ghost.className = "pointer-events-none fixed z-[100] max-w-[80vw] truncate rounded-[var(--radius-control)] border border-primary bg-white px-3 py-2 text-sm font-medium text-navy shadow-lg";
  document.body.appendChild(ghost);
  document.body.dataset.taskDrag = "true";
  from.dataset.touchDragging = "true";
  const box = scroller(from);
  let point = { x, y };
  let current: { el: Element; target: TouchTarget } | null = null;
  let frame = 0;

  const place = () => {
    ghost.style.left = `${Math.max(8, point.x - 40)}px`;
    ghost.style.top = `${point.y - 48}px`;
    const hit = touchTargetAt(point.x, point.y, item, from);
    if (hit?.el !== current?.el) {
      current?.target.setOver(false);
      hit?.target.setOver(true);
      current = hit;
    }
    hit?.target.move?.({ target: hit.under, x: point.x, y: point.y });
  };
  const autoscroll = () => {
    const edge = 72;
    const rect = box === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : box.getBoundingClientRect();
    const top = Math.max(rect.top, 0);
    const bottom = Math.min(rect.bottom, window.innerHeight);
    const step = point.y < top + edge ? -Math.ceil((top + edge - point.y) / 6) : point.y > bottom - edge ? Math.ceil((point.y - bottom + edge) / 6) : 0;
    if (step) {
      box.scrollTop += step;
      place();
    }
    frame = requestAnimationFrame(autoscroll);
  };
  const move = (event: TouchEvent) => {
    event.preventDefault(); // hold the page still: the finger is carrying a task
    const touch = event.touches[0];
    if (!touch) return;
    point = { x: touch.clientX, y: touch.clientY };
    place();
  };
  const finish = (drop: boolean) => () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("touchmove", move);
    window.removeEventListener("touchend", end);
    window.removeEventListener("touchcancel", cancel);
    ghost.remove();
    delete document.body.dataset.taskDrag;
    delete from.dataset.touchDragging;
    const hit = drop ? touchTargetAt(point.x, point.y, item, from) : null;
    current?.target.setOver(false);
    current = null;
    if (hit) hit.target.drop(item, { target: hit.under, x: point.x, y: point.y });
  };
  const end = finish(true);
  const cancel = finish(false);
  window.addEventListener("touchmove", move, { passive: false });
  window.addEventListener("touchend", end);
  window.addEventListener("touchcancel", cancel);
  place();
  frame = requestAnimationFrame(autoscroll);
}

const HOLD_MS = 450;
let hold: { timer: ReturnType<typeof setTimeout>; x: number; y: number; dragging: boolean } | null = null;

/**
 * Touch props for a plain task card (not a list row): hold it about half a second to pick it up and drag
 * it; moving the finger first scrolls as usual. Only arms when the page has somewhere to drop by touch.
 */
export function touchHoldProps(item: Item, enabled = true) {
  if (!enabled) return {};
  return {
    onTouchStart: (event: React.TouchEvent<HTMLElement>) => {
      if (hold) clearTimeout(hold.timer);
      hold = null;
      const t = event.touches[0];
      if (event.touches.length !== 1 || !touchDragAvailable()) return;
      const el = event.currentTarget;
      const h = {
        x: t.clientX,
        y: t.clientY,
        dragging: false,
        timer: setTimeout(() => {
          if (hold !== h) return;
          h.dragging = true;
          startTouchDrag(item, el, h.x, h.y);
        }, HOLD_MS),
      };
      hold = h;
    },
    onTouchMove: (event: React.TouchEvent) => {
      const t = event.touches[0];
      if (hold && !hold.dragging && Math.hypot(t.clientX - hold.x, t.clientY - hold.y) > 10) {
        clearTimeout(hold.timer);
        hold = null;
      }
    },
    onTouchEnd: (event: React.TouchEvent) => {
      if (!hold) return;
      clearTimeout(hold.timer);
      if (hold.dragging) event.preventDefault(); // the drag handled it: no tap afterwards
      hold = null;
    },
    onTouchCancel: () => {
      if (hold) clearTimeout(hold.timer);
      hold = null;
    },
    onContextMenu: (event: React.MouseEvent) => {
      if (touchDragAvailable()) event.preventDefault(); // a long press drags; no callout menu
    },
  };
}
