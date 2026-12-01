"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, Flame, Pencil } from "lucide-react";
import { colorOf, DayCell, DisciplineIcon, DisciplineSheet, MissedNudge, MonthNav } from "@/components/disciplines";
import { useAreas } from "@/lib/data";
import { today } from "@/lib/dates";
import { cadenceLabel, EMPTY, ruleOf, useDisciplineChecks, useDisciplines } from "@/lib/disciplines";
import { daysInMonth, dow, monthRate, streak } from "@/lib/streaks";

export default function DisciplinePage() {
  const { id } = useParams<{ id: string }>();
  const t = today();
  const [month, setMonth] = useState(t.slice(0, 7));
  const [editing, setEditing] = useState(false);
  const { disciplines, loading } = useDisciplines();
  const all = useDisciplineChecks();
  const { areas } = useAreas();
  const d = disciplines.find((x) => x.id === id);

  const back = (
    <Link href="/disciplines" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted hover:text-navy">
      <ChevronLeft className="size-4" aria-hidden="true" />Disciplines
    </Link>
  );
  if (!d) return <div className="mx-auto max-w-xl">{back}{!loading && <p className="mt-4 text-sm text-muted">This discipline is gone or archived.</p>}</div>;

  const c = all.get(d.id) ?? EMPTY;
  const color = colorOf(d, areas);
  const area = areas.find((a) => a.id === d.area_id);
  const s = streak(ruleOf(d), c, t);
  const r = monthRate(ruleOf(d), c, month, t);
  const days = daysInMonth(month);
  const lead = (dow(days[0]) + 6) % 7; // weeks start on Monday
  const kpi = "rounded-[10px] border border-line bg-white p-3 text-center";

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center justify-between">
        {back}
        <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-sm font-medium text-primary hover:bg-primary-soft">
          <Pencil className="size-4" aria-hidden="true" />Edit
        </button>
      </div>
      <header className="flex items-center gap-3">
        <DisciplineIcon d={d} color={color} size="lg" />
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-navy">{d.name}</h1>
          <p className="text-sm text-muted">{[area?.name, cadenceLabel(d), d.smallest && `smallest version: ${d.smallest}`].filter(Boolean).join(" · ")}</p>
        </div>
      </header>
      {s.missedLast && <MissedNudge />}
      <div className="grid grid-cols-3 gap-2">
        <div className={kpi}>
          <span className="flex items-center justify-center gap-1 text-xl font-bold tabular-nums text-navy"><Flame className="size-4" style={{ color: s.current ? color : "var(--muted)" }} aria-hidden="true" />{s.current}</span>
          <span className="text-[11px] text-muted">{s.unit === "week" ? "week" : "day"} streak</span>
        </div>
        <div className={kpi}><span className="block text-xl font-bold tabular-nums text-navy">{s.best}</span><span className="text-[11px] text-muted">best</span></div>
        <div className={kpi}>
          {d.cadence === "weekly"
            ? <><span className="block text-xl font-bold tabular-nums text-navy">{days.filter((day) => c.get(day) === "done").length}</span><span className="text-[11px] text-muted">sessions this month</span></>
            : <><span className="block text-xl font-bold tabular-nums text-navy">{r.due ? `${Math.round((100 * r.done) / r.due)}%` : "–"}</span><span className="text-[11px] text-muted">{r.done} of {r.due} this month</span></>}
        </div>
      </div>
      <div className="flex justify-center"><MonthNav month={month} onChange={setMonth} /></div>
      <div className="grid grid-cols-7 gap-1.5" aria-label={`${d.name}, month`}>
        {["M", "T", "W", "T", "F", "S", "S"].map((h, i) => <span key={i} className="text-center text-[11px] font-medium text-muted">{h}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {days.map((day) => <DayCell key={day} d={d} day={day} checks={c} color={color} showDate className="h-10 w-full !rounded-lg md:h-12" />)}
      </div>
      <p className="text-xs text-muted">Tap a day: done, then excused (sick, travel), then clear. One miss is forgiven; two in a row reset the streak.</p>
      {d.why && (
        <section className="rounded-[var(--radius-card)] border border-line bg-white p-3.5">
          <h2 className="text-xs font-semibold text-muted">Why it matters</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm text-navy">{d.why}</p>
        </section>
      )}
      {editing && <DisciplineSheet d={d} onClose={() => setEditing(false)} />}
    </div>
  );
}
