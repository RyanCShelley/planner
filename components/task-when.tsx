"use client";

import { fmtTime, toHours } from "@/lib/blocks";
import { addDays, dayLabel, firstOfNextMonth, nextMonday, today } from "@/lib/dates";

type WhenProps = {
  date: string | null;
  time: string | null;
  onChange: (date: string | null, time: string | null) => void;
};

const summary = "flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-sm [&::-webkit-details-marker]:hidden";
const picker = "min-h-11 w-full min-w-0 rounded-lg border border-line bg-bg px-2 text-base text-text";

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
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-semibold">Date &amp; time</legend>
      <div className="divide-y divide-line rounded-xl border border-line bg-surface">
        <details>
          <summary aria-label="Choose date" aria-description={date ? dayLabel(date) : "No date"} className={summary}>
            <span className="font-medium">Date</span>
            <span className="text-muted">{date ? dayLabel(date) : "No date"} <span aria-hidden="true">▾</span></span>
          </summary>
          <div className="space-y-3 px-3 pb-3">
            <div className="flex flex-wrap gap-2">
              {shortcuts.map(([label, target]) => (
                <button type="button" key={label} aria-pressed={date === target}
                  className="min-h-11 rounded-lg border border-line px-3 text-sm aria-pressed:border-accent aria-pressed:bg-accent/10"
                  onClick={() => onChange(target, target ? time : null)}>{label}</button>
              ))}
            </div>
            <input aria-label="Date" type="date" value={date ?? ""}
              onChange={(event) => onChange(event.target.value || null, event.target.value ? time : null)} className={picker} />
          </div>
        </details>
        <details>
          <summary aria-label="Choose time" aria-description={time ? fmtTime(toHours(time)) : "No time"} className={summary}>
            <span className="font-medium">Time</span>
            <span className="text-muted">{time ? fmtTime(toHours(time)) : "No time"} <span aria-hidden="true">▾</span></span>
          </summary>
          <div className="space-y-2 px-3 pb-3">
            <input aria-label="Time" type="time" value={time?.slice(0, 5) ?? ""}
              onChange={(event) => onChange(event.target.value ? (date ?? current) : date, event.target.value || null)} className={picker} />
            {!date && <p className="text-xs text-muted">Choosing a time also sets the date to today.</p>}
            {time && (
              <button type="button" className="min-h-11 rounded-lg border border-line px-3 text-sm"
                onClick={() => onChange(date, null)}>Clear time</button>
            )}
          </div>
        </details>
      </div>
    </fieldset>
  );
}
