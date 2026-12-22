import { addDays } from "./dates.ts";
import { isWeekday } from "./today.ts";
import type { CalendarEvent } from "./integrations";
import type { DayOff } from "./types";

const HOLIDAY_PATTERN =
  /\b(holiday|vacation|pto|out of office|ooo|day off|days off|time off|off work|christmas|thanksgiving|new year|memorial day|labor day|independence day|july 4|4th of july|good friday|easter|mlk|martin luther king|presidents'? day|juneteenth|veterans'? day|columbus day|indigenous peoples)\b/i;

/** Returns the matching Days Off entry if `day` falls inside a user-configured day/range off. */
export function isInDaysOff(day: string, daysOff: DayOff[]): DayOff | null {
  return daysOff.find((d) => d.start_date <= day && day <= d.end_date) ?? null;
}

/** True when `day` is a weekend OR inside a user-configured day/range off. */
export function isDayOff(day: string, daysOff: DayOff[]): boolean {
  return !isWeekday(day) || Boolean(isInDaysOff(day, daysOff));
}

/** Finds a holiday, vacation, or out-of-office event on `day`'s raw calendar (including all-day events). */
export function detectHolidayEvent(
  events: Pick<CalendarEvent, "title" | "calendar_name" | "declined" | "all_day" | "start" | "end">[],
  day?: string,
): Pick<CalendarEvent, "title" | "calendar_name" | "declined" | "all_day" | "start" | "end"> | null {
  for (const ev of events) {
    if (ev.declined) continue;
    if (day && ev.start) {
      if (ev.all_day) {
        const s = ev.start.slice(0, 10);
        const e = (ev.end ?? "").slice(0, 10);
        // Google Calendar all-day end dates are exclusive (e.g. start=Dec 25, end=Dec 26).
        const inRange = e && e > s ? s <= day && day < e : s === day;
        if (!inRange) continue;
      } else if (ev.start.slice(0, 10) !== day) {
        continue;
      }
    }
    const title = (ev.title ?? "").trim();
    const cal = (ev.calendar_name ?? "").trim();
    if (HOLIDAY_PATTERN.test(title) || (ev.all_day && /holiday/i.test(cal))) {
      return ev;
    }
  }
  return null;
}

/** Next working day after `fromDay` (skips weekends and any configured days off). */
export function nextWorkday(fromDay: string, daysOff: DayOff[]): string {
  for (let i = 1; i <= 45; i++) {
    const candidate = addDays(fromDay, i);
    if (!isDayOff(candidate, daysOff)) return candidate;
  }
  return addDays(fromDay, 1);
}

/** Next `count` working days after `fromDay`. */
export function upcomingWorkdays(fromDay: string, daysOff: DayOff[], count = 5): string[] {
  const out: string[] = [];
  for (let i = 1; i <= 45 && out.length < count; i++) {
    const candidate = addDays(fromDay, i);
    if (!isDayOff(candidate, daysOff)) out.push(candidate);
  }
  return out.length ? out : [addDays(fromDay, 1)];
}
