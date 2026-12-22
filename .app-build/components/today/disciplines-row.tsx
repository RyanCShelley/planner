"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { today } from "@/lib/dates";
import { EMPTY, ruleOf, setCheck, useDisciplineChecks, useDisciplines } from "@/lib/disciplines";
import { isScheduled, mondayOf, shift, streak } from "@/lib/streaks";

/** Today's disciplines as small cards: the name, the streak, and a circle to check off. */
export function DisciplinesRow() {
  const t = today();
  const { disciplines } = useDisciplines();
  const all = useDisciplineChecks();
  if (!disciplines.length) return null;
  const due = disciplines.filter((d) => isScheduled(ruleOf(d), t) && t >= d.start_date);
  const done = due.filter((d) => all.get(d.id)?.get(t) === "done").length;
  return (
    <section aria-labelledby="today-disciplines">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id="today-disciplines" className="text-[15px] font-bold text-navy"><Link href="/disciplines" className="hover:text-primary">Disciplines</Link></h2>
        <span className="text-[11px] text-muted">{done} of {due.length} done today</span>
      </div>
      {due.length === 0 ? <p className="text-sm text-muted">Nothing scheduled today. Rest well.</p> : (
        <ul className="grid grid-cols-3 gap-2 md:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
          {due.map((d) => {
            const checks = all.get(d.id) ?? EMPTY;
            const on = checks.get(t) === "done";
            const s = streak(ruleOf(d), checks, t);
            const week = d.cadence === "weekly" ? Array.from({ length: 7 }, (_, i) => checks.get(shift(mondayOf(t), i))).filter((x) => x === "done").length : null;
            const run = `${s.current} ${s.unit}${s.current === 1 ? "" : "s"}`;
            return (
              <li key={d.id}>
                <button type="button" aria-pressed={on} title={d.smallest ? `${d.name}. Smallest version: ${d.smallest}` : d.name}
                  aria-label={`${d.name}, ${run} in a row${week !== null ? `, ${week} of ${d.times_per_week} this week` : ""}${d.smallest ? `. Smallest version: ${d.smallest}` : ""}`}
                  onClick={() => void setCheck(d, t, on ? null : "done")}
                  className={`flex h-[54px] w-full flex-col justify-center rounded-xl border px-2.5 text-left transition-colors active:scale-[0.98] ${on ? "border-[#C9DDF5] bg-primary-soft" : "border-line bg-white"}`}>
                  <span className="block w-full truncate text-[11px] font-semibold text-muted">{d.name}</span>
                  <span className="flex w-full items-center justify-between gap-1">
                    <span className="truncate text-[15px] font-bold leading-5 text-navy">{week !== null ? `${week} of ${d.times_per_week}` : run}</span>
                    <span className={`grid size-[17px] shrink-0 place-items-center rounded-full border-[1.5px] ${on ? "border-primary bg-primary text-white" : "border-line-strong bg-white"}`}>
                      {on && <Check className="size-2.5" strokeWidth={4} aria-hidden="true" />}
                    </span>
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
