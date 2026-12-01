"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, today, weekStart } from "@/lib/dates";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

function monthOf(iso: string) {
  return iso.slice(0, 7) + "-01";
}

function shiftMonth(first: string, n: number) {
  const [y, m] = first.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

function monthTitle(first: string) {
  const [y, m] = first.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

/** "Today", "Tomorrow", "Yesterday" or "Wed, Dec 2". */
export function dayHeading(iso: string) {
  const t = today();
  if (iso === t) return "Today";
  if (iso === addDays(t, 1)) return "Tomorrow";
  if (iso === addDays(t, -1)) return "Yesterday";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/**
 * The Today page's title doubles as a day switcher: the title opens a month calendar, the arrows step a
 * day, and "Back to today" returns. Days with open tasks carry a dot.
 */
export function DaySwitcher({ day, onChange, busyDays }: { day: string; onChange: (iso: string) => void; busyDays: Set<string> }) {
  const t = today();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(monthOf(day));
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setMonth(monthOf(day));
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open, day]);

  // Six Monday-first weeks always cover the month.
  const cells = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(weekStart(month), i)), [month]);
  const pick = (iso: string) => {
    setOpen(false);
    onChange(iso);
  };
  const arrow = "grid size-11 place-items-center rounded-[var(--radius-control)] text-navy hover:bg-surface-muted md:size-9";

  return (
    <div ref={ref} className="relative flex min-w-0 items-center gap-1">
      <h1 className="-ml-2 min-w-0 shrink">
        <button type="button" aria-haspopup="dialog" aria-expanded={open} title="Choose a day"
          onClick={() => setOpen((value) => !value)}
          className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-left text-[28px] font-bold leading-9 tracking-[-0.02em] text-navy hover:bg-surface-muted">
          <span className="truncate">{dayHeading(day)}</span>
          <ChevronDown className={`size-5 shrink-0 text-muted ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      </h1>
      <button type="button" aria-label="Show previous day" onClick={() => onChange(addDays(day, -1))} className={arrow}>
        <ChevronLeft className="size-5" aria-hidden="true" />
      </button>
      <button type="button" aria-label="Show next day" onClick={() => onChange(addDays(day, 1))} className={arrow}>
        <ChevronRight className="size-5" aria-hidden="true" />
      </button>
      {day !== t && (
        <button type="button" aria-label="Back to today" onClick={() => onChange(t)}
          className="ml-1 inline-flex min-h-11 shrink-0 items-center rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm font-medium text-navy hover:border-line-strong md:min-h-9">
          Today
        </button>
      )}

      {open && (
        <div role="dialog" aria-label="Choose a day"
          className="absolute left-0 top-full z-30 mt-1 w-[19rem] rounded-[var(--radius-card)] border border-line bg-white p-3 shadow-[0_12px_32px_rgba(11,36,54,0.14)]">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-navy" aria-live="polite">{monthTitle(month)}</p>
            <div className="flex items-center">
              <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} className={arrow}>
                <ChevronLeft className="size-4" aria-hidden="true" />
              </button>
              <button type="button" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} className={arrow}>
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 text-center text-[11px] font-medium text-muted" aria-hidden="true">
            {WEEKDAYS.map((w, i) => <span key={i} className="py-1">{w}</span>)}
          </div>
          <div role="grid" aria-label={monthTitle(month)} className="grid grid-cols-7 gap-0.5">
            {cells.map((iso) => {
              const inMonth = iso.slice(0, 7) === month.slice(0, 7);
              const selected = iso === day;
              const isToday = iso === t;
              const label = new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
              return (
                <button key={iso} type="button" role="gridcell" aria-selected={selected} aria-current={isToday ? "date" : undefined}
                  aria-label={`${label}${busyDays.has(iso) ? ", has tasks" : ""}`} onClick={() => pick(iso)}
                  className={`relative grid h-10 place-items-center rounded-[var(--radius-control)] text-sm tabular-nums
                    ${selected ? "bg-primary font-semibold text-white" : isToday ? "font-semibold text-primary hover:bg-primary-soft" : inMonth ? "text-navy hover:bg-surface-muted" : "text-muted/60 hover:bg-surface-muted"}`}>
                  {Number(iso.slice(8))}
                  {busyDays.has(iso) && (
                    <span aria-hidden="true" className={`absolute bottom-1 size-1 rounded-full ${selected ? "bg-white" : "bg-primary"}`} />
                  )}
                </button>
              );
            })}
          </div>
          {day !== t && (
            <button type="button" aria-label="Back to today" onClick={() => pick(t)} className="mt-2 min-h-11 w-full rounded-[var(--radius-control)] text-sm font-medium text-primary hover:bg-primary-soft md:min-h-9">
              Back to today
            </button>
          )}
        </div>
      )}
    </div>
  );
}
