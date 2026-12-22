"use client";

// Disciplines: loading, check-ins, and turning a repeating task into a discipline.
import { useMemo } from "react";
import { changed, db, mutate, showError, useTableRows } from "./data";
import { today } from "./dates";
import { setPendingDelete } from "./pending-deletes";
import { removeItemFiles } from "./attachments";
import { notify } from "./task-moves";
import type { CheckStatus, Checks, Rule } from "./streaks";
import type { Discipline, DisciplineCheck, Item } from "./types";

export function useDisciplines() {
  const { rows } = useTableRows<Discipline>("disciplines", () =>
    db().from("disciplines").select("*").is("archived_at", null).order("sort").order("created_at"), [], "disciplines:active");
  return { disciplines: rows ?? [], loading: rows === null };
}

/** Every check-in, grouped by discipline. A year of five disciplines is under 2,000 small rows. */
export function useDisciplineChecks() {
  const { rows } = useTableRows<DisciplineCheck>("discipline_checks", () =>
    db().from("discipline_checks").select("id,discipline_id,day,status").order("day").limit(10000), [], "discipline_checks:all");
  return useMemo(() => {
    const by = new Map<string, Map<string, CheckStatus>>();
    for (const c of rows ?? []) {
      if (!by.has(c.discipline_id)) by.set(c.discipline_id, new Map());
      by.get(c.discipline_id)!.set(c.day, c.status);
    }
    return by;
  }, [rows]);
}

export const EMPTY: Checks = new Map();
export const ruleOf = (d: Discipline): Rule => ({ cadence: d.cadence, days: d.days, times_per_week: d.times_per_week, start_date: d.start_date });

/** Sets a day's check-in, or clears it with null. */
export function setCheck(d: Discipline, day: string, status: CheckStatus | null) {
  if (status === null) return mutate(db().from("discipline_checks").delete().eq("discipline_id", d.id).eq("day", day), "discipline_checks");
  return mutate(db().from("discipline_checks").upsert({ discipline_id: d.id, day, status }, { onConflict: "discipline_id,day" }), "discipline_checks");
}

export const CADENCES: [Discipline["cadence"], string][] = [
  ["daily", "Daily"],
  ["weekdays", "Weekdays"],
  ["days", "Set days"],
  ["weekly", "Times a week"],
];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function cadenceLabel(d: Pick<Discipline, "cadence" | "days" | "times_per_week">) {
  switch (d.cadence) {
    case "daily": return "Daily";
    case "weekdays": return "Weekdays";
    case "weekly": return `${d.times_per_week ?? 1}× a week`;
    case "days": return [...(d.days ?? [])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((n) => WD[n]).join(", ");
  }
}

/** A repeating task's schedule, as a discipline's. */
export function cadenceFromTask(item: Item): Pick<Discipline, "cadence" | "days" | "times_per_week"> {
  switch (item.repeat) {
    case "daily": return { cadence: "daily", days: null, times_per_week: null };
    case "weekdays": return { cadence: "weekdays", days: null, times_per_week: null };
    case "days": return item.repeat_days?.length ? { cadence: "days", days: item.repeat_days, times_per_week: null } : { cadence: "daily", days: null, times_per_week: null };
    case "weekly": {
      const day = item.due_date ? new Date(`${item.due_date}T12:00:00`).getDay() : null;
      return day === null ? { cadence: "weekly", days: null, times_per_week: 1 } : { cadence: "days", days: [day], times_per_week: null };
    }
    default: return { cadence: "weekly", days: null, times_per_week: 1 };
  }
}

/** Moves a repeating task to Disciplines: the discipline is made and the task removed, with Undo for both. */
export async function makeDiscipline(item: Item, icon = "flame") {
  const { data, error } = await db().from("disciplines").insert({
    name: item.title.slice(0, 120), area_id: item.area_id, role_id: item.role_id, icon,
    start_date: today(), sort: Date.now() % 1_000_000_000, ...cadenceFromTask(item),
  }).select("id").single();
  if (error || !data) {
    showError(error?.message ?? "Couldn't make the discipline");
    return false;
  }
  setPendingDelete(item.id, true);
  changed();
  let settled = false;
  notify({
    message: "Moved to Disciplines",
    undo: () => {
      settled = true;
      setPendingDelete(item.id, false);
      void mutate(db().from("disciplines").delete().eq("id", data.id));
    },
    onExpire: () => {
      if (settled) return;
      settled = true;
      void removeItemFiles(item.id).then(() => db().from("items").delete().eq("id", item.id)).then(({ error: e }) => {
        if (e) {
          showError(e.message);
          setPendingDelete(item.id, false);
        }
        changed();
      });
    },
  });
  return true;
}
