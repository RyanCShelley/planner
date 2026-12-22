"use client";

// Subtasks (Ryan, 2026-12-22): smaller steps under a task, one level. One with no date follows its main task's day;
// one with its own date also shows on that day by itself. Every list on screen reads the same loaded set.

import { useMemo, useSyncExternalStore } from "react";
import { CHANGED, db, mutate, showError, useTableRows } from "./data";
import { usePendingDeletes } from "./pending-deletes";
import { notify } from "./task-moves";
import type { Item } from "./types";

type Main = Pick<Item, "id" | "title" | "due_date" | "due_time">;
export type Subtask = Item & { parent: Main };

let rows: Subtask[] = [];
let stop: (() => void) | null = null;
let asked = 0;
const listeners = new Set<() => void>();
const NONE: Subtask[] = [];

async function load() {
  const mine = ++asked;
  const { data, error } = await db().from("items")
    .select("*, parent:parent_id!inner(id, title, due_date, due_time, done_at)")
    .is("parent.done_at", null).order("created_at");
  if (mine !== asked) return; // A newer load is on its way.
  if (error) return showError(error.message);
  rows = (data ?? []) as unknown as Subtask[];
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!stop) {
    void load();
    const channel = db().channel("subtasks").on("postgres_changes", { event: "*", schema: "public", table: "items" }, () => void load()).subscribe();
    window.addEventListener(CHANGED, load);
    stop = () => {
      window.removeEventListener(CHANGED, load);
      void db().removeChannel(channel);
    };
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    stop?.();
    stop = null;
  };
}

/** Subtasks of every open task, done ones included, in the order they were added. */
function useAll() {
  const all = useSyncExternalStore(subscribe, () => rows, () => NONE);
  const hidden = usePendingDeletes();
  return useMemo(() => all.filter((s) => !hidden.has(s.id)), [all, hidden]);
}

/** Main task id to its subtasks. */
export function useSubtasks() {
  const all = useAll();
  return useMemo(() => {
    const by = new Map<string, Subtask[]>();
    for (const s of all) by.set(s.parent_id!, [...(by.get(s.parent_id!) ?? []), s]);
    return by;
  }, [all]);
}

/** Subtask id to its main task's title, for a subtask shown by itself. */
export function useMainTitles() {
  const all = useAll();
  return useMemo(() => new Map(all.map((s) => [s.id, s.parent.title])), [all]);
}

/** One task's subtasks for its card, also when the task is done. */
export function useSubtasksOf(id: string) {
  const { rows: mine } = useTableRows<Item>("items", () => db().from("items").select("*").eq("parent_id", id).order("created_at"), [id]);
  const hidden = usePendingDeletes();
  return useMemo(() => (mine ?? []).filter((s) => !hidden.has(s.id)), [mine, hidden]);
}

export const addSubtask = (mainId: string, title: string) =>
  mutate(db().from("items").insert({ title: title.trim().slice(0, 500), parent_id: mainId }));

/** Puts a task under another one. Its project, batch, goal and repeat come from the main task, so Undo puts them back. */
export async function makeSubtask(item: Item, main: Pick<Item, "id" | "title">) {
  const { area_id, work, project_id, goal_id, milestone_id, role_id, batch_id, chunk, repeat, repeat_days, someday } = item;
  const ok = await mutate(db().from("items").update({ parent_id: main.id }).eq("id", item.id));
  if (ok) notify({
    message: `Now a subtask of ${main.title}`,
    undo: () => void mutate(db().from("items").update({
      parent_id: null, area_id, work: !!work, project_id, goal_id, milestone_id: milestone_id ?? null, role_id, batch_id: batch_id ?? null,
      chunk: chunk ?? null, repeat, repeat_days, someday: !!someday,
    }).eq("id", item.id)),
  });
  return ok;
}

/** Takes a subtask out on its own: it keeps the day it was on, and stays in the main task's project or batch. */
export async function makeOwnTask(sub: Item) {
  const { data: main, error } = await db().from("items").select("due_date, due_time, due_window, project_id, goal_id, batch_id").eq("id", sub.parent_id!).single();
  if (error) return showError(error.message), false;
  const { due_date, due_time, due_window, ...home } = main as Pick<Item, "due_date" | "due_time" | "due_window" | "project_id" | "goal_id" | "batch_id">;
  const day = sub.due_date ? {} : { due_date, due_time, due_window };
  const ok = await mutate(db().from("items").update({ parent_id: null, ...home, ...day }).eq("id", sub.id));
  if (ok) notify({
    message: "Now its own task",
    undo: () => void mutate(db().from("items").update({
      parent_id: sub.parent_id, due_date: sub.due_date, due_time: sub.due_time, due_window: sub.due_window ?? null,
    }).eq("id", sub.id)),
  });
  return ok;
}

