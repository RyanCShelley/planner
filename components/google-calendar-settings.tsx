"use client";

import { Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
