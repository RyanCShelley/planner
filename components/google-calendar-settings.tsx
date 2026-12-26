"use client";

import { useEffect, useState } from "react";
import { Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fetchCalendars, setCalendarShown, unhide, useCalendarHides, type CalendarChoice } from "@/lib/calendar-choices";
import { db, mutate, useTableRows } from "@/lib/data";
import { connectGoogleCalendar } from "@/lib/integrations";

type GoogleRow = { id: string; scope: string | null; updated_at: string };
// Helm only reads. A grant from before Dec 16 may still carry edit access until it is reconnected.
const EDIT_SCOPES = ["https://www.googleapis.com/auth/calendar", "https://www.googleapis.com/auth/calendar.events"];

/** Settings → Connections: Google Calendar, read only. Feeds Plan the days and Review › Past meetings. */
export function GoogleCalendarSettings() {
  const { rows } = useTableRows<GoogleRow>("user_integrations", () =>
    db().from("user_integrations").select("id, scope, updated_at").eq("provider", "google_calendar"));
  const row = rows?.[0];
  const canEdit = !!row?.scope && row.scope.split(" ").some((s) => EDIT_SCOPES.includes(s));

  return (
    <section aria-labelledby="google-calendar" className="space-y-4">
      <div className="max-w-xl">
        <h2 id="google-calendar" className="text-lg font-semibold text-navy">Google Calendar</h2>
        <p className="text-[13px] leading-5 text-muted">
          Read only. Helm shows your meetings on Plan the days and in Review › Past meetings, and never changes your calendar.
        </p>
      </div>
      <Card className="space-y-3 p-4">
        {rows === null ? null : row ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold text-success">Connected</p>
              <div className="flex gap-2">
                {canEdit && <Button size="sm" onClick={() => void connectGoogleCalendar()}>Reconnect as read only</Button>}
                <Button size="sm" variant="ghost" onClick={() => void mutate(db().from("user_integrations").delete().eq("id", row.id))}>
                  <Unplug className="size-4" aria-hidden="true" />Disconnect
                </Button>
              </div>
            </div>
            {canEdit && (
              <p className="text-xs leading-5 text-muted">
                This connection still has edit access from before Helm went read only. Reconnect to drop it, then remove the old
                access at <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline">Google › Third-party connections</a>.
              </p>
            )}
            <CalendarPicker />
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">Not connected.</p>
            <Button size="sm" onClick={() => void connectGoogleCalendar()}>Connect Google Calendar</Button>
          </div>
        )}
      </Card>
    </section>
  );
}

/** Which calendars show, and the events he hid. */
function CalendarPicker() {
  const [calendars, setCalendars] = useState<CalendarChoice[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { hides } = useCalendarHides();
  // Hiding a calendar from an event, or on another device, moves its switch here too.
  useEffect(() => {
    let live = true;
    fetchCalendars().then((c) => { if (live) { setCalendars(c); setFailed(false); } }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [hides]);
  const events = hides.filter((h) => h.scope === "event" || h.scope === "series");

  async function toggle(c: CalendarChoice) {
    const set = (shown: boolean) => setCalendars((all) => all?.map((x) => (x.id === c.id ? { ...x, shown } : x)) ?? null);
    set(!c.shown);
    if (!(await setCalendarShown(c, !c.shown))) set(c.shown);
  }

  return (
    <div className="border-t border-line pt-3">
      <h3 className="text-sm font-semibold text-navy">Show these calendars</h3>
      {failed && !calendars ? <p role="alert" className="py-2 text-sm text-muted">Google Calendar didn&apos;t answer. Open Settings again in a minute.</p>
        : !calendars ? <p aria-busy="true" className="py-2 text-sm text-muted">Reading your calendars…</p>
        : (
          <ul className="mt-1 divide-y divide-line">
            {calendars.map((c) => (
              <li key={c.id}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2 text-[15px] text-navy">
                  <span className="min-w-0 flex-1 break-words">{c.name}</span>
                  <input type="checkbox" role="switch" checked={c.shown} onChange={() => void toggle(c)} aria-label={c.name} className="peer sr-only" />
                  <span aria-hidden="true" className="relative h-[26px] w-11 shrink-0 rounded-full bg-line-strong transition-colors after:absolute after:left-[3px] after:top-[3px] after:size-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-[18px] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary" />
                </label>
              </li>
            ))}
          </ul>
        )}
      {events.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <h3 className="text-sm font-semibold text-navy">Hidden events</h3>
          <ul className="mt-1 divide-y divide-line">
            {events.map((h) => (
              <li key={h.id} className="flex min-h-12 items-center justify-between gap-3 text-[15px] text-navy">
                <span className="min-w-0 break-words py-2">{h.label ?? "An event"}{h.scope === "series" && <span className="block text-xs text-muted">Every time</span>}</span>
                <Button size="sm" variant="ghost" aria-label={`Show ${h.label ?? "this event"} again`} onClick={() => void unhide(h)}>Show</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
