"use client";

// Saving what shows from Google Calendar. Nothing here changes Google.
import { api } from "./app-shell";
import { type CalendarHide, type HideScope } from "./calendar-hides";
import { db, mutate, useTableRows } from "./data";
import { authHeaders, type CalendarEvent } from "./integrations";
import { notify } from "./task-moves";

export type CalendarChoice = { id: string; name: string; color: string | null; primary: boolean; shown: boolean };

export function useCalendarHides() {
  const { rows } = useTableRows<CalendarHide>("calendar_hides", () =>
    db().from("calendar_hides").select("id, scope, key, label").order("created_at", { ascending: false }), [], "calendar_hides:all");
  return { hides: rows ?? NONE, loading: rows === null };
}
const NONE: CalendarHide[] = [];

export async function fetchCalendars(): Promise<CalendarChoice[]> {
  const res = await fetch(api("/api/calendar/calendars"), { headers: await authHeaders() });
  if (!res.ok) throw new Error("calendars");
  return ((await res.json()) as { calendars: CalendarChoice[] }).calendars;
}

const save = (scope: HideScope, key: string, label: string) =>
  mutate(db().from("calendar_hides").upsert({ scope, key, label: label.slice(0, 300) }, { onConflict: "user_id,scope,key" }), "calendar_hides");

/** Turn a whole calendar on or off in helm. */
export async function setCalendarShown(c: Pick<CalendarChoice, "id" | "name">, shown: boolean) {
  if (!(await save(shown ? "show" : "calendar", c.id, c.name))) return false;
  return mutate(db().from("calendar_hides").delete().eq("scope", shown ? "calendar" : "show").eq("key", c.id), "calendar_hides");
}

export const unhide = (h: Pick<CalendarHide, "scope" | "key">) =>
  mutate(db().from("calendar_hides").delete().eq("scope", h.scope).eq("key", h.key), "calendar_hides");

/** Hide one event, or every occurrence of it. The toast can undo it; Settings lists it. */
export async function hideEvent(e: Pick<CalendarEvent, "id" | "series_id" | "title" | "start">, every: boolean) {
  const scope = every ? "series" : "event";
  const key = every ? e.series_id! : e.id;
  const day = new Date(e.start.length === 10 ? `${e.start}T12:00:00` : e.start).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (await save(scope, key, every ? e.title : `${e.title}, ${day}`)) notify({ message: `Hidden: ${e.title}`, undo: () => void unhide({ scope, key }) });
}
