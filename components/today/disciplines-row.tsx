"use client";

import Link from "next/link";
import { Check, Sun } from "lucide-react";
import { today } from "@/lib/dates";
import { EMPTY, ruleOf, setCheck, useDisciplineChecks, useDisciplines } from "@/lib/disciplines";
import { isScheduled, mondayOf, shift, streak } from "@/lib/streaks";

/** Today's disciplines feed card: clean 2-column checkable tiles with full names and streaks. */
export function DisciplinesRow() {
  const t = today();
  const { disciplines } = useDisciplines();
  const all = useDisciplineChecks();
  if (!disciplines.length) return null;
  const due = disciplines.filter((d) => isScheduled(ruleOf(d), t) && t >= d.start_date);
  const done = due.filter((d) => all.get(d.id)?.get(t) === "done").length;
  const pct = due.length > 0 ? Math.round((done / due.length) * 100) : 0;

  return (
    <section
      aria-labelledby="today-disciplines"
      className="rounded-[18px] border border-line bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(16,35,55,0.03)] md:px-5"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-idea-bg text-idea">
            <Sun className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="today-disciplines" className="text-[14.5px] font-bold leading-tight text-navy">
              <Link href="/disciplines" className="hover:text-primary">Disciplines</Link>
            </h2>
            <p className="text-[11.5px] text-muted">{done} of {due.length} done today</p>
          </div>
        </div>
        {due.length > 0 && (
          <span className="shrink-0 rounded-full bg-success-bg px-2.5 py-0.5 text-[11px] font-semibold text-success">
            {pct}%
          </span>
        )}
      </div>

      {due.length === 0 ? (
        <p className="text-sm text-muted">Nothing scheduled today. Rest well.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {due.map((d) => {
            const checks = all.get(d.id) ?? EMPTY;
            const on = checks.get(t) === "done";
            const s = streak(ruleOf(d), checks, t);
            const week =
              d.cadence === "weekly"
                ? Array.from({ length: 7 }, (_, i) => checks.get(shift(mondayOf(t), i))).filter((x) => x === "done").length
                : null;
            const run = `${s.current} ${s.unit}${s.current === 1 ? "" : "s"}`;
            return (
              <li key={d.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  title={d.smallest ? `${d.name}. Smallest version: ${d.smallest}` : d.name}
                  aria-label={`${d.name}, ${run} in a row${week !== null ? `, ${week} of ${d.times_per_week} this week` : ""}${d.smallest ? `. Smallest version: ${d.smallest}` : ""}`}
                  onClick={() => void setCheck(d, t, on ? null : "done")}
                  className={`flex min-h-[54px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors active:scale-[0.98] ${
                    on ? "border-[#C9DDF5] bg-primary-soft/80" : "border-line bg-bg/60 hover:border-line-strong"
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-semibold leading-tight text-navy">{d.name}</span>
                    <span className="mt-0.5 block truncate text-[11px] font-medium text-muted">
                      {week !== null ? `${week} of ${d.times_per_week}` : run}
                    </span>
                  </span>
                  <span
                    className={`grid size-5 shrink-0 place-items-center rounded-full border-[1.5px] ${
                      on ? "border-primary bg-primary text-white" : "border-line-strong bg-white"
                    }`}
                  >
                    {on && <Check className="size-3" strokeWidth={3.5} aria-hidden="true" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
