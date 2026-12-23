"use client";

import Link from "next/link";
import { useState } from "react";
import { Flame } from "lucide-react";
import { colorOf, DayCell, DisciplineIcon, MissedNudge, MonthNav, monthName, NewDisciplineButton, StreakBadge } from "@/components/disciplines";
import { useAreas } from "@/lib/data";
import { today } from "@/lib/dates";
import { cadenceLabel, EMPTY, ruleOf, useDisciplineChecks, useDisciplines } from "@/lib/disciplines";
import { daysInMonth, dow, isScheduled, monthRate, shift, streak } from "@/lib/streaks";
import type { Area, Discipline } from "@/lib/types";
import type { Checks } from "@/lib/streaks";

const WD = ["S", "M", "T", "W", "T", "F", "S"];

export default function DisciplinesPage() {
  const t = today();
  const [month, setMonth] = useState(t.slice(0, 7));
  const { disciplines, loading } = useDisciplines();
  const checks = useDisciplineChecks();
  const { areas } = useAreas();

  const dueToday = disciplines.filter((d) => isScheduled(ruleOf(d), t));
  const doneToday = dueToday.filter((d) => (checks.get(d.id) ?? EMPTY).get(t) === "done").length;

  return (
    <div className="mx-auto max-w-[1280px] space-y-5 pb-12">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-navy md:text-[34px]">Disciplines</h1>
          <p className="mt-1 text-sm text-muted">Today&apos;s check-offs and streaks</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden md:block"><MonthNav month={month} onChange={setMonth} /></div>
          <div className="hidden md:block"><NewDisciplineButton /></div>
          <div className="md:hidden"><NewDisciplineButton compact /></div>
        </div>
      </header>

      {disciplines.length > 0 && (
        <section
          aria-label="Today's progress"
          className="rounded-[20px] border border-[#D4E4F7] bg-[#EDF4FC] px-5 py-4"
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary">Today</p>
          <p className="mt-1 text-[24px] font-bold leading-tight tracking-[-0.02em] text-navy md:text-[28px]">
            {doneToday} of {dueToday.length || disciplines.length} complete
          </p>
          <p className="mt-0.5 text-sm text-muted">A small win, repeated.</p>
        </section>
      )}

      {!loading && !disciplines.length && (
        <div className="rounded-[20px] border border-dashed border-line-strong bg-white p-6 text-sm text-muted">
          <p className="font-semibold text-navy">No disciplines yet.</p>
          <p className="mt-1">Add the practices you keep on repeat (Scripture, workouts, dev time, reading). Check them off from Today and watch the chain grow. You can also move a repeating task here from its details with &ldquo;Make it a discipline&rdquo;.</p>
        </div>
      )}

      {disciplines.length > 0 && (
        <>
          <MonthGrid month={month} disciplines={disciplines} checks={checks} areas={areas} today={t} />
          <TwoWeeks disciplines={disciplines} checks={checks} areas={areas} today={t} />
        </>
      )}
    </div>
  );
}

/** Mac: the paper tracker. Rows of disciplines by days of the month. */
function MonthGrid({ month, disciplines, checks, areas, today: t }: {
  month: string; disciplines: Discipline[]; checks: Map<string, Checks>; areas: Area[]; today: string;
}) {
  const days = daysInMonth(month);
  return (
    <div className="hidden md:block">
      {/* relative: the screen-reader-only labels inside are positioned; without it they escape this scroller, widen the
          page and make an iPad (or a narrow Mac window) zoom out and slide sideways. */}
      <div className="relative overflow-x-auto rounded-[20px] border border-line bg-white shadow-[0_1px_3px_rgba(16,35,55,0.03)]">
        <table aria-label={`Disciplines, ${monthName(month)}`} className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              <th scope="col" className="w-52 py-2.5 pl-4 text-left text-xs font-medium text-muted">Discipline</th>
              {days.map((day) => {
                const wd = dow(day);
                const isToday = day === t;
                return (
                  <th key={day} scope="col" className={`px-px py-2 text-center text-[10px] font-medium ${wd === 0 || wd === 6 ? "text-muted/70" : "text-muted"}`}>
                    {WD[wd]}
                    <span className={`mx-auto mt-0.5 block w-5 rounded-[5px] text-[11px] font-semibold ${isToday ? "bg-navy text-white" : wd === 0 || wd === 6 ? "text-muted/80" : "text-navy"}`}>{Number(day.slice(8))}</span>
                  </th>
                );
              })}
              <th scope="col" className="pl-3 pr-1 text-xs font-medium text-muted">Streak</th>
              <th scope="col" className="px-1 text-xs font-medium text-muted">Best</th>
              <th scope="col" className="pl-1 pr-3 text-xs font-medium text-muted">Rate</th>
            </tr>
          </thead>
          <tbody>
            {disciplines.map((d) => {
              const c = checks.get(d.id) ?? EMPTY;
              const color = colorOf(d, areas);
              const s = streak(ruleOf(d), c, t);
              const r = monthRate(ruleOf(d), c, month, t);
              const sessions = days.filter((day) => c.get(day) === "done").length;
              return (
                <tr key={d.id} data-discipline={d.name}>
                  <th scope="row" className="max-w-52 border-t border-line py-2 pl-4 pr-2 text-left font-normal">
                    <Link href={`/disciplines/${d.id}`} className="group flex items-center gap-2.5">
                      <DisciplineIcon d={d} color={color} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-navy group-hover:underline">{d.name}</span>
                        <span className="block truncate text-xs text-muted">{cadenceLabel(d)}{d.smallest ? ` · ${d.smallest}` : ""}</span>
                        {s.missedLast && <MissedNudge />}
                      </span>
                    </Link>
                  </th>
                  {days.map((day) => (
                    <td key={day} className="border-t border-line px-px py-2 text-center">
                      <div className="grid place-items-center"><DayCell d={d} day={day} checks={c} color={color} /></div>
                    </td>
                  ))}
                  <td className="border-t border-line pl-3 pr-1 text-center">
                    <span className="inline-flex items-center gap-0.5 text-[15px] font-bold tabular-nums text-navy">
                      <Flame className="size-3.5" style={{ color: s.current ? color : "var(--muted)" }} aria-hidden="true" />{s.current}
                      <span className="sr-only"> {s.unit} streak</span>
                    </span>
                    <span className="block text-[11px] text-muted">{s.unit === "week" ? "weeks" : "days"}</span>
                  </td>
                  <td className="border-t border-line px-1 text-center"><span className="text-[15px] font-bold tabular-nums text-navy">{s.best}</span><span className="block text-[11px] text-muted">best</span></td>
                  <td className="border-t border-line pl-1 pr-3 text-center">
                    {d.cadence === "weekly"
                      ? <><span className="text-[13px] font-bold tabular-nums text-navy">{sessions}</span><span className="block text-[11px] text-muted">sessions</span></>
                      : <><span className="text-[13px] font-bold tabular-nums text-navy">{r.due ? `${Math.round((100 * r.done) / r.due)}%` : "–"}</span><span className="block text-[11px] text-muted">{r.done}/{r.due}</span></>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Legend />
    </div>
  );
}

function Legend() {
  const sw = "inline-block size-3.5 rounded";
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
      <span className="inline-flex items-center gap-1.5"><span className={`${sw} bg-primary`} />Done</span>
      <span className="inline-flex items-center gap-1.5"><span className={`${sw} border-[1.5px] border-line-strong bg-white`} />Missed</span>
      <span className="inline-flex items-center gap-1.5"><span className="mx-1 inline-block size-1 rounded-full bg-line-strong" />Not scheduled</span>
      <span className="inline-flex items-center gap-1.5"><span className={`${sw} border border-line-strong [background:repeating-linear-gradient(135deg,#fff_0_3px,var(--line-strong)_3px_4.5px)]`} />Excused: keeps the streak</span>
      <span className="ml-auto">Tap a day: done, then excused, then clear. A missed day resets the streak; excused days don't.</span>
    </div>
  );
}

/** iPhone: the last two weeks per discipline; tap a name for its month. */
function TwoWeeks({ disciplines, checks, areas, today: t }: {
  disciplines: Discipline[]; checks: Map<string, Checks>; areas: Area[]; today: string;
}) {
  const days = Array.from({ length: 14 }, (_, i) => shift(t, i - 13));
  return (
    <div className="space-y-2.5 md:hidden">
      <div className="grid grid-cols-[repeat(14,1fr)] gap-1 px-[15px] text-center text-[10px] text-muted" aria-hidden="true">
        {days.map((day) => <span key={day} className={day === t ? "font-bold text-navy" : ""}>{WD[dow(day)]}</span>)}
      </div>
      {disciplines.map((d) => {
        const c = checks.get(d.id) ?? EMPTY;
        const color = colorOf(d, areas);
        const s = streak(ruleOf(d), c, t);
        return (
          <section key={d.id} aria-label={d.name} data-discipline={d.name} className="rounded-[20px] border border-line bg-white px-4 py-3.5 shadow-[0_1px_3px_rgba(16,35,55,0.03)]">
            <Link href={`/disciplines/${d.id}`} className="flex items-center gap-2.5">
              <DisciplineIcon d={d} color={color} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-navy">{d.name}</span>
                <span className="block truncate text-xs text-muted">{cadenceLabel(d)}</span>
              </span>
              <span className="text-right">
                <StreakBadge d={d} checks={c} color={color} className="text-[15px] text-navy" />
                <span className="block text-[11px] text-muted">best {s.best}{s.unit === "week" ? "w" : ""}</span>
              </span>
            </Link>
            <div className="mt-2.5 grid grid-cols-[repeat(14,1fr)] gap-1">
              {days.map((day) => <DayCell key={day} d={d} day={day} checks={c} color={color} className="h-[22px] w-full" />)}
            </div>
            {s.missedLast && <div className="mt-2"><MissedNudge /></div>}
          </section>
        );
      })}
    </div>
  );
}
