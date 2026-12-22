"use client";

// Part 5 (E4): Set a single day off or a date range (vacation, holiday, PTO).
// No Teamwork and no Workday wrap on weekends or days off; Daily review stays.

import { useEffect, useRef, useState } from "react";
import { CalendarOff, Plus, Trash2, X } from "lucide-react";
import { addDayOff, deleteDayOff, useDaysOff } from "@/lib/data";
import { today } from "@/lib/dates";

function fmtRange(start: string, end: string) {
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };
  return start === end ? fmt(start) : `${fmt(start)} – ${fmt(end)}`;
}

export function DaysOffManager({ defaultDay }: { defaultDay?: string }) {
  const t = defaultDay ?? today();
  const { daysOff } = useDaysOff();
  const [start, setStart] = useState(t);
  const [end, setEnd] = useState(t);
  const [label, setLabel] = useState("Day off");
  const [saving, setSaving] = useState(false);

  const upcoming = daysOff.filter((d) => d.end_date >= t);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!start) return;
    setSaving(true);
    try {
      await addDayOff(start, end >= start ? end : start, label);
      setLabel("Day off");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Teamwork and Workday wrap turn off automatically on weekends and any day off you set here. Your personal tasks,
        disciplines, events, and evening Daily review stay.
      </p>

      <form onSubmit={(e) => void submit(e)} className="space-y-3 rounded-2xl border border-line bg-bg p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-muted">
            Start date
            <input
              type="date"
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                if (e.target.value > end) setEnd(e.target.value);
              }}
              className="mt-1 h-10 w-full rounded-xl border border-line bg-white px-3 text-base text-navy outline-none focus:border-primary md:text-sm"
            />
          </label>
          <label className="block text-xs font-semibold text-muted">
            End date
            <input
              type="date"
              value={end}
              min={start}
              onChange={(e) => setEnd(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-line bg-white px-3 text-base text-navy outline-none focus:border-primary md:text-sm"
            />
          </label>
        </div>

        <label className="block text-xs font-semibold text-muted">
          Label
          <input
            type="text"
            value={label}
            maxLength={80}
            placeholder="Holiday, vacation, family day..."
            onChange={(e) => setLabel(e.target.value)}
            className="mt-1 h-10 w-full rounded-xl border border-line bg-white px-3 text-base text-navy outline-none focus:border-primary md:text-sm"
          />
        </label>

        <button
          type="submit"
          disabled={saving || !start}
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
        >
          <Plus className="size-4" aria-hidden="true" />
          {start === end ? "Add day off" : "Add date range"}
        </button>
      </form>

      {upcoming.length > 0 && (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-white">
          {upcoming.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-4 py-3">
              <CalendarOff className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-navy">{d.label}</p>
                <p className="text-xs text-muted">{fmtRange(d.start_date, d.end_date)}</p>
              </div>
              <button
                type="button"
                aria-label={`Remove ${d.label}`}
                onClick={() => void deleteDayOff(d.id)}
                className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-muted hover:text-danger"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DaysOffSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-navy/50 backdrop-blur-sm md:items-center md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Days off"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl md:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-lg font-bold text-navy">Days off</h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close days off"
            onClick={onClose}
            className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-muted"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <DaysOffManager />
        </div>
      </div>
    </div>
  );
}
