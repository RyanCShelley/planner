"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, RefreshCw } from "lucide-react";
import { AskChat, AskTitle } from "@/components/ask-helm";
import { EventSheet } from "@/components/event-sheet";
import { useCalendarHides } from "@/lib/calendar-choices";
import { visibleEvents } from "@/lib/calendar-hides";
import { addDays, today } from "@/lib/dates";
import { groupUpcomingEvents } from "@/lib/events";
import { fetchCalendarEvents, type CalendarEvent } from "@/lib/integrations";

const WINDOW_DAYS = 14;

export default function EventsPage() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <EventsView /> : <div className="min-h-dvh" aria-busy="true" />;
}

function EventsView() {
  const t = today();
  const end = addDays(t, WINDOW_DAYS - 1);
  const [state, setState] = useState<{
    loading: boolean;
    connected: boolean;
    events: CalendarEvent[];
  }>({ loading: true, connected: true, events: [] });
  const [refreshing, setRefreshing] = useState(false);
  const [picked, setPicked] = useState<CalendarEvent | null>(null);
  const { hides } = useCalendarHides();

  async function load(manual = false) {
    if (manual) setRefreshing(true);
    try {
      const res = await fetchCalendarEvents(t, end);
      setState({ loading: false, connected: res.connected, events: res.events ?? [] });
    } catch {
      setState((cur) => ({ ...cur, loading: false }));
    } finally {
      if (manual) setRefreshing(false);
    }
  }

  useEffect(() => {
    void load(false);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, end, hides]); // Un-hiding brings an event back from Google, so read again.

  const groups = useMemo(() => groupUpcomingEvents(visibleEvents(state.events, hides), t, end, t), [state.events, hides, t, end]);

  return (
    <div className="mx-auto max-w-3xl xl:-my-8 xl:-mr-8 xl:grid xl:max-w-none xl:grid-cols-[minmax(0,1fr)_377px] xl:gap-x-8">
      <div className="min-w-0 space-y-5 pb-12 xl:py-8">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-navy md:text-[34px]">
              Events
            </h1>
            <p className="mt-1 text-sm text-muted">Upcoming calendar · View only</p>
          </div>
          {state.connected && (
            <button
              type="button"
              onClick={() => void load(true)}
              disabled={refreshing}
              aria-label="Refresh events"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-primary hover:border-primary hover:bg-primary-soft disabled:opacity-50"
            >
              <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
              Refresh
            </button>
          )}
        </header>

        {state.loading ? (
          <div className="space-y-4" aria-busy="true">
            <div className="h-44 rounded-[20px] border border-line bg-white" />
            <div className="h-32 rounded-[20px] border border-line bg-white" />
          </div>
        ) : !state.connected ? (
          <section className="rounded-[20px] border border-line bg-white p-6 text-center shadow-[0_1px_3px_rgba(16,35,55,0.03)]">
            <div className="mx-auto grid size-12 place-items-center rounded-full bg-primary-soft text-primary">
              <CalendarDays className="size-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-bold text-navy">Google Calendar isn&apos;t connected</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
              Connect Google Calendar (read-only) in Settings to see all of your upcoming events here.
            </p>
            <Link
              href="/settings#connections"
              className="mt-4 inline-flex h-10 items-center rounded-full bg-primary px-5 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]"
            >
              Open Connections
            </Link>
          </section>
        ) : groups.length === 0 ? (
          <section className="rounded-[20px] border border-line bg-white p-6 text-center shadow-[0_1px_3px_rgba(16,35,55,0.03)]">
            <p className="text-base font-semibold text-navy">No upcoming events in the next two weeks.</p>
            <p className="mt-1 text-sm text-muted">Your calendar looks wide open.</p>
          </section>
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <section
                key={group.day}
                aria-label={group.heading}
                className="rounded-[20px] border border-line bg-white px-5 py-4 shadow-[0_1px_3px_rgba(16,35,55,0.03)]"
              >
                <div className="mb-2 flex items-center gap-2">
                  <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary">
                    {group.heading}
                  </h2>
                  {group.isToday && (
                    <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">
                      Today
                    </span>
                  )}
                </div>

                <ul className="divide-y divide-line">
                  {group.events.map((ev) => (
                    <li key={`${group.day}-${ev.id}`}>
                      <button type="button" aria-haspopup="dialog" onClick={() => setPicked(state.events.find((e) => e.id === ev.id) ?? null)}
                        className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-4 rounded-xl px-2 py-3 text-left hover:bg-surface-muted">
                      <span
                        className={`w-[74px] shrink-0 pt-0.5 text-[13px] font-semibold tabular-nums ${
                          ev.allDay ? "text-primary" : "text-primary"
                        }`}
                      >
                        {ev.timeLabel}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[15px] font-semibold leading-snug ${ev.declined ? "text-muted line-through" : "text-navy"}`}>
                          {ev.title}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted">
                          {ev.calendarName}
                          {ev.declined ? " · Declined" : ""}
                        </span>
                      </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      <EventSheet event={picked} onClose={() => setPicked(null)} />

      {/* Docked Ask Helm rail on Mac (xl+) */}
      <aside
        data-ask-docked
        aria-label="Ask Helm"
        className="hidden min-w-0 flex-col border-l border-line bg-white xl:sticky xl:top-0 xl:flex xl:h-dvh"
      >
        <div className="flex h-14 shrink-0 items-center border-b border-line px-4">
          <AskTitle subtitle="Upcoming events" />
        </div>
        <AskChat />
      </aside>
    </div>
  );
}
