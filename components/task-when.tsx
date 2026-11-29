"use client";

import { fmtTime, toHours } from "@/lib/blocks";
import { addDays, dayLabel, firstOfNextMonth, nextMonday, today } from "@/lib/dates";

type WhenProps = {
  date: string | null;
  time: string | null;
  onChange: (date: string | null, time: string | null) => void;
};

export function TaskWhen({ date, time, onChange }: WhenProps) {
  const current = today();
  const shortcuts = [
    ["Today", current],
    ["Tomorrow", addDays(current, 1)],
    ["Next week", nextMonday(current)],
    ["Next month", firstOfNextMonth(current)],
    ["Clear date", null],
  ] as const;

  return (
    <details className="rounded-xl border border-line bg-surface">
      <summary className="min-h-11 cursor-pointer px-3 py-2.5 text-sm font-medium">
        When <span className="ml-2 font-normal text-muted">{date ? dayLabel(date) : "Anytime"}{time && date ? ` · ${fmtTime(toHours(time))}` : ""}</span>
      </summary>
      <div className="space-y-3 border-t border-line px-3 py-3">
        <div className="flex flex-wrap gap-2">
          {shortcuts.map(([label, target]) => (
            <button
              type="button"
              key={label}
              aria-pressed={date === target}
              className="min-h-11 rounded-lg border border-line px-3 text-sm aria-pressed:border-accent aria-pressed:bg-accent/10"
              onClick={() => onChange(target, target ? time : null)}
            >{label}</button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="min-w-0 text-sm text-muted">
            Date
            <input type="date" value={date ?? ""} onChange={(e) => onChange(e.target.value || null, e.target.value ? time : null)}
              className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-line bg-bg px-2 text-base text-text" />
          </label>
          <label className="min-w-0 text-sm text-muted">
            Time
            <input type="time" value={time?.slice(0, 5) ?? ""} onChange={(e) => onChange(date ?? current, e.target.value || null)}
              className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-line bg-bg px-2 text-base text-text" />
          </label>
        </div>
      </div>
    </details>
  );
}
