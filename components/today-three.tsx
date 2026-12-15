"use client";

// B6: Today's three, pinned at the top of Today, and when the daily prompts arrive. (End the day: start-end-day.tsx.)
import { Pin } from "lucide-react";
import { db, MAX_PICKS, mutate, pickForDay, saveUserSettings, unpick, useGoals, useUserSettings } from "@/lib/data";
import { notify, useTaskDrop, type DropAt } from "@/lib/task-moves";
import { useTouch } from "@/lib/use-media-query";
import type { Area, Item } from "@/lib/types";
import { ItemList } from "./item-row";

/** The day's picked tasks, and a way to pick more from what is on the day (goal-linked first). */
export function TodayThree({ day, picks, candidates, areas, onOpen, activeId }: {
  day: string;
  picks: Item[];
  candidates: Item[];
  areas: Area[];
  onOpen: (item: Item) => void;
  activeId?: string | null;
}) {
  const { goals } = useGoals();
  const goalTitle = (item: Item) => goals.find((g) => g.id === item.goal_id)?.goal;
  const options = [...candidates].sort((a, b) => Number(!a.goal_id) - Number(!b.goal_id) || Number(b.must) - Number(a.must));
  const done = picks.filter((p) => p.done_at).length;
  const touch = useTouch();
  const full = picks.length >= MAX_PICKS;
  const drop = useTaskDrop((item, at) => void dropIntoThree(item, at, day, picks), { touch: true });
  if (!picks.length && !options.length) return null;
  return (
    <section aria-labelledby="today-three-heading" {...drop.props}
      className="space-y-2 rounded-[var(--radius-card)] border border-primary/30 bg-primary-soft/40 p-3 transition-colors [body[data-task-drag]_&]:border-dashed [body[data-task-drag]_&]:border-primary data-[drop-over]:!border-solid data-[drop-over]:!bg-primary-soft data-[drop-over]:ring-4 data-[drop-over]:ring-primary/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="today-three-heading" className="flex items-center gap-1.5 text-[15px] font-semibold text-navy">
          <Pin className="size-4 text-primary" aria-hidden="true" />Today&apos;s three
        </h2>
        <span className="text-xs text-muted [body[data-task-drag]_&]:hidden">{picks.length ? `${done} of ${picks.length} done` : touch ? "Hold a task and drag it here" : "Drag tasks here, up to three"}</span>
        <span className="hidden text-xs font-medium text-primary [body[data-task-drag]_&]:inline">{full ? "Full: drop on one to swap it" : `Drop to add · ${MAX_PICKS - picks.length} ${MAX_PICKS - picks.length === 1 ? "spot" : "spots"} left`}</span>
      </div>
      {picks.length > 0 && <ItemList items={picks} areas={areas} onOpen={onOpen} activeId={activeId} showDate={false} />}
      {picks.length < MAX_PICKS && options.length > 0 && (
        <select value="" aria-label="Add to Today's three" onChange={(e) => {
          const item = options.find((o) => o.id === e.target.value);
          if (item) void pickForDay(item, day, picks);
        }} className="h-9 w-full rounded-[var(--radius-control)] border border-line bg-white px-2.5 text-sm text-navy outline-none focus:border-primary">
          <option value="">{picks.length ? "Add another…" : "Pick from today's tasks…"}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>{o.title}{goalTitle(o) ? ` · toward ${goalTitle(o)}` : ""}</option>
          ))}
        </select>
      )}
    </section>
  );
}

const rowId = (at: DropAt) => at.target instanceof Element ? at.target.closest("[data-task-row]")?.getAttribute("data-task-row") : null;

/**
 * A task dropped on Today's three joins it while there is room. When the three are full, dropping it on
 * one of them swaps that one back out to the list. A pick dropped on another pick swaps their places.
 */
async function dropIntoThree(item: Item, at: DropAt, day: string, picks: Item[]) {
  const target = picks.find((p) => p.id === rowId(at) && p.id !== item.id);
  const mine = picks.find((p) => p.id === item.id);
  const pickAt = (id: string, rank: number, extra = {}) => mutate(db().from("items").update({ picked_for: day, pick_rank: rank, ...extra }).eq("id", id));
  const clear = (id: string) => mutate(db().from("items").update({ picked_for: null, pick_rank: null }).eq("id", id));
  if (mine) {
    // Reorder: swap two picks (a slot is freed first, since each place holds one task).
    if (!target || !mine.pick_rank || !target.pick_rank) return;
    const swap = async (a: Item, b: Item) => (await clear(a.id)) && (await pickAt(b.id, a.pick_rank!)) && pickAt(a.id, b.pick_rank!);
    if (await swap(mine, target)) notify({ message: "Reordered Today's three", undo: () => void swap({ ...mine, pick_rank: target.pick_rank }, { ...target, pick_rank: mine.pick_rank }) });
    return;
  }
  const before = { due_date: item.due_date, block_id: item.block_id };
  const move = item.due_date === day ? {} : { due_date: day, block_id: null };
  if (picks.length < MAX_PICKS) {
    if (await pickForDay(item, day, picks)) notify({ message: "Added to Today's three", undo: () => void mutate(db().from("items").update({ picked_for: null, pick_rank: null, ...before }).eq("id", item.id)) });
    return;
  }
  if (target?.pick_rank) {
    const rank = target.pick_rank;
    if ((await clear(target.id)) && (await pickAt(item.id, rank, move))) notify({
      message: `Swapped in for ${target.title}`,
      undo: async () => (await mutate(db().from("items").update({ picked_for: null, pick_rank: null, ...before }).eq("id", item.id))) && void pickAt(target.id, rank),
    });
    return;
  }
  notify({ message: "Today's three is full. Drop the task on one of them to swap it." });
}

/** A pick dragged back to the list leaves Today's three (it stays on today). */
export async function dropOutOfThree(item: Item) {
  const rank = item.pick_rank;
  const day = item.picked_for;
  if (!rank || !day) return;
  if (await unpick(item)) notify({ message: "Removed from Today's three", undo: () => void mutate(db().from("items").update({ picked_for: day, pick_rank: rank }).eq("id", item.id)) });
}

/** When the morning (pick up to three) and End the day notifications arrive; both are weekdays only. */
export function PromptSettings() {
  const settings = useUserSettings();
  const on = settings?.daily_prompts ?? true;
  const morning = (settings?.morning_time ?? "07:30").slice(0, 5);
  const evening = (settings?.evening_time ?? "16:00").slice(0, 5);
  const input = "h-9 rounded-[var(--radius-control)] border border-line bg-white px-2 text-sm text-navy outline-none focus:border-primary";
  return (
    <fieldset className="space-y-2 border-t border-line pt-3 text-sm">
      <legend className="sr-only">Daily prompts</legend>
      <label className="flex items-center gap-2 font-medium text-navy">
        <input type="checkbox" checked={on} onChange={(e) => void saveUserSettings({ daily_prompts: e.target.checked })} className="size-4 accent-[var(--primary)]" />
        Daily prompts on this account&apos;s devices
      </label>
      {on && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted">
          <label className="flex items-center gap-2">Pick up to three (weekdays) at
            <input type="time" value={morning} onChange={(e) => e.target.value && void saveUserSettings({ morning_time: e.target.value })} className={input} />
          </label>
          <label className="flex items-center gap-2">End the day (weekdays) at
            <input type="time" value={evening} onChange={(e) => e.target.value && void saveUserSettings({ evening_time: e.target.value })} className={input} />
          </label>
        </div>
      )}
    </fieldset>
  );
}
