// Which Google calendars and events show in helm. Pure rules, so they run under `node --test` as well as in the app.
// The API applies the same rules (api/index.py), so Ask Helm, the morning brief and reviews follow them too.
import type { CalendarEvent } from "./integrations";

export type HideScope = "event" | "series" | "calendar" | "show";
export type CalendarHide = { id: string; scope: HideScope; key: string; label: string | null };

/** An event's Google id without its calendar, so a copy on another calendar matches too. When Google splits a series
    ("this and following"), the new part gets an _R suffix; it is still the same series. */
export const bareId = (key: string) => key.slice(key.indexOf(":") + 1).replace(/_R\d{8}(T\d{6}Z?)?$/, "");

/** Events left after his hides: instant on this device, before the API's own filter catches up. */
export function visibleEvents<T extends Pick<CalendarEvent, "id" | "series_id" | "calendar_id">>(events: T[], hides: CalendarHide[]): T[] {
  const of = (scope: HideScope) => new Set(hides.filter((h) => h.scope === scope).map((h) => (scope === "calendar" ? h.key : bareId(h.key))));
  const one = of("event"), all = of("series"), calendars = of("calendar");
  if (!one.size && !all.size && !calendars.size) return events;
  return events.filter((e) =>
    !one.has(bareId(e.id)) && !(e.series_id && all.has(bareId(e.series_id))) && !(e.calendar_id && calendars.has(e.calendar_id)));
}
