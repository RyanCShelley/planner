"use client";

// Disciplines: practices kept on repeat and tracked as streaks, apart from tasks.
import Link from "next/link";
import { useId, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Flame, Plus, X } from "lucide-react";
import { db, mutate, useAreas } from "@/lib/data";
import { dayLabel, today } from "@/lib/dates";
import { CADENCES, EMPTY, cadenceLabel, ruleOf, setCheck, useDisciplineChecks, useDisciplines } from "@/lib/disciplines";
import { AreaIcon } from "@/lib/icons";
import { dayState, isScheduled, mondayOf, nextStatus, shift, streak, type Checks, type DayState } from "@/lib/streaks";
import type { Area, Discipline } from "@/lib/types";
import { IconPicker } from "./icon-picker";
import { RoleSelect } from "./role-ui";
import { Button } from "./ui/button";
import { Segmented } from "./ui/segmented";
import { useMobileDialog } from "./use-mobile-dialog";

export const colorOf = (d: Discipline, areas: Area[]) => {
  const area = areas.find((a) => a.id === d.area_id);
  return area ? `var(--area-${area.color})` : "var(--muted)";
};

export function DisciplineIcon({ d, color, size = "md" }: { d: Discipline; color: string; size?: "md" | "lg" }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-lg ${size === "lg" ? "size-10" : "size-8"}`}
      style={{ backgroundColor: `color-mix(in srgb, ${color} 14%, white)`, color }}>
      <AreaIcon icon={d.icon} className={size === "lg" ? "size-5" : "size-4"} />
    </span>
  );
}

const STATE_TEXT: Record<DayState, string> = {
  done: "done", excused: "excused", missed: "missed", rest: "not scheduled", open: "not done",
  today: "not done yet", future: "later", before: "before it started",
};

/** One day of a discipline. Tapping cycles done, excused, clear. */
export function DayCell({ d, day, checks, color, className = "size-5", showDate }: {
  d: Discipline;
  day: string;
  checks: Checks;
  color: string;
  className?: string;
  showDate?: boolean;
}) {
  const t = today();
  const state = dayState(ruleOf(d), checks, day, t);
  const look: Record<DayState, string> = {
    done: "text-white",
    excused: "border border-line-strong text-muted [background:repeating-linear-gradient(135deg,#fff_0_3px,var(--line-strong)_3px_4.5px)]",
    missed: "border-[1.5px] border-line-strong bg-white text-muted",
    rest: "text-muted/60",
    open: "border-[1.5px] border-line bg-white text-muted",
    today: "border-2 border-primary bg-white text-navy",
    future: "text-muted/50",
    before: "text-muted/50",
  };
  const num = Number(day.slice(8));
  return (
    <button type="button" disabled={state === "future"} data-state={state}
      aria-label={`${d.name}, ${dayLabel(day)}: ${STATE_TEXT[state]}`}
      onClick={() => void setCheck(d, day, nextStatus(checks.get(day)))}
      className={`relative grid place-items-center rounded-[5px] text-[12px] font-semibold transition-transform active:scale-90 disabled:cursor-default ${look[state]} ${className}`}
      style={state === "done" ? { backgroundColor: color } : undefined}>
      {showDate ? num : state === "done" ? <Check className="size-3" strokeWidth={3.5} aria-hidden="true" /> : null}
      {state === "rest" && !showDate && <span className="size-1 rounded-full bg-line-strong" />}
      {state === "rest" && showDate && <span className="absolute bottom-1 size-1 rounded-full bg-line-strong" />}
    </button>
  );
}

export function StreakBadge({ d, checks, color, className = "" }: { d: Discipline; checks: Checks; color: string; className?: string }) {
  const s = streak(ruleOf(d), checks, today());
  return (
    <span className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${className}`} title={`Best ${s.best}`}>
      <Flame className="size-3.5" style={{ color: s.current ? color : undefined }} aria-hidden="true" />
      {s.current}{s.unit === "week" ? "w" : ""}{d.target_days && s.unit === "day" ? <span className="font-medium opacity-70">/{d.target_days}</span> : null}
      <span className="sr-only">{s.unit === "week" ? " week" : " day"} streak{d.target_days && s.unit === "day" ? ` of ${d.target_days} to make it a routine` : ""}</span>
    </span>
  );
}

export const MissedNudge = () => (
  <span className="inline-flex whitespace-nowrap rounded-full bg-idea-bg px-2 py-0.5 text-[11px] font-semibold text-idea">Missed last time · don&apos;t miss twice</span>
);

const WEEK_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

type Rhythm = { day: string; state: "full" | "some" | "none" | "rest" | "future"; done: number; of: number };

/** Mon to Sun of this week: how many of the day's scheduled disciplines got done. */
function weekRhythm(disciplines: Discipline[], all: Map<string, Checks>, t: string): Rhythm[] {
  const monday = mondayOf(t);
  return Array.from({ length: 7 }, (_, i) => {
    const day = shift(monday, i);
    if (day > t) return { day, state: "future", done: 0, of: 0 };
    let done = 0;
    let of = 0;
    for (const d of disciplines) {
      const st = dayState(ruleOf(d), all.get(d.id) ?? EMPTY, day, t);
      if (st === "done") { done++; of++; }
      else if (st === "missed" || st === "today") of++;
    }
    return { day, done, of, state: of === 0 ? "rest" : done === of ? "full" : done > 0 ? "some" : "none" };
  });
}

function RhythmDots({ rhythm, t, compact }: { rhythm: Rhythm[]; t: string; compact?: boolean }) {
  return (
    <ol aria-label="This week" className={`flex ${compact ? "justify-between" : "gap-2"}`}>
      {rhythm.map((r, i) => {
        const fill = r.state === "full" ? "bg-primary border-primary" : r.state === "some" ? "border-primary [background:linear-gradient(90deg,var(--primary)_50%,white_50%)]"
          : r.state === "none" ? "border-line-strong bg-white" : "border-dashed border-line bg-white";
        const text = r.state === "future" ? "later" : r.state === "rest" ? "nothing scheduled" : `${r.done} of ${r.of} done`;
        return (
          <li key={r.day} className="flex flex-col items-center gap-1" aria-label={`${dayLabel(r.day)}: ${text}`}>
            <span className={`text-[10px] font-semibold ${r.day === t ? "text-primary" : "text-muted"}`} aria-hidden="true">{WEEK_LETTERS[i]}</span>
            <span className={`size-3.5 rounded-full border-[1.5px] ${fill} ${r.day === t ? "ring-2 ring-primary/30 ring-offset-1" : ""}`} aria-hidden="true" />
          </li>
        );
      })}
    </ol>
  );
}

/** The hub's Discipline Track: today's disciplines as one-tap pills, today's progress and this week's rhythm. */
export function TodayDisciplines() {
  const t = today();
  const { disciplines } = useDisciplines();
  const all = useDisciplineChecks();
  const { areas } = useAreas();
  if (!disciplines.length) return null;
  const due = disciplines.filter((d) => isScheduled(ruleOf(d), t) && t >= d.start_date);
  const doneCount = due.filter((d) => all.get(d.id)?.get(t) === "done").length;
  const pct = due.length ? Math.round((doneCount / due.length) * 100) : 0;
  const rhythm = weekRhythm(disciplines, all, t);
  const bar = (
    <div className="h-2 overflow-hidden rounded-full bg-surface-muted" role="progressbar" aria-label="Disciplines done today"
      aria-valuemin={0} aria-valuemax={due.length} aria-valuenow={doneCount}>
      <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
    </div>
  );
  const seeMonth = <Link href="/disciplines" className="text-xs font-semibold text-primary hover:underline">See month ›</Link>;

  return (
    <section aria-labelledby="today-disciplines" className="rounded-[var(--radius-panel)] border border-line bg-white p-4 md:grid md:grid-cols-[minmax(0,1fr)_240px] md:gap-5 md:p-5">
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-2">
          <h2 id="today-disciplines" className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
            <Flame className="size-4 text-primary" aria-hidden="true" />Disciplines
          </h2>
          <span className="text-xs text-muted md:hidden">{doneCount} of {due.length} today</span>
        </div>
        <div className="mt-2.5 md:hidden">{bar}</div>
        {due.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing scheduled today. Rest well.</p> : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {due.map((d) => {
              const checks = all.get(d.id) ?? EMPTY;
              const on = checks.get(t) === "done";
              const color = colorOf(d, areas);
              const weekDone = d.cadence === "weekly" ? Array.from({ length: 7 }, (_, i) => checks.get(shift(mondayOf(t), i))).filter((x) => x === "done").length : null;
              const label = `${d.name}${weekDone !== null ? `, ${weekDone} of ${d.times_per_week} this week` : ""}${d.smallest ? `. Smallest version: ${d.smallest}` : ""}`;
              return (
                <li key={d.id}>
                  <button type="button" aria-pressed={on} aria-label={label} title={d.smallest ? `Smallest version: ${d.smallest}` : undefined}
                    onClick={() => void setCheck(d, t, on ? null : "done")}
                    className="inline-flex h-11 items-center gap-2 rounded-full border pl-1.5 pr-3 text-sm font-medium text-navy transition-colors active:scale-[0.97] md:h-10"
                    style={on ? { backgroundColor: `color-mix(in srgb, ${color} 12%, white)`, borderColor: `color-mix(in srgb, ${color} 40%, white)` } : { borderColor: "var(--line)" }}>
                    <span className={`grid size-7 place-items-center rounded-full border-[1.5px] ${on ? "text-white" : "border-line-strong"}`}
                      style={on ? { backgroundColor: color, borderColor: color } : { color }}>
                      {on ? <Check className="size-4" strokeWidth={3} aria-hidden="true" /> : <AreaIcon icon={d.icon} className="size-3.5" />}
                    </span>
                    {d.name}
                    {weekDone !== null && <span className="text-xs text-muted">{weekDone}/{d.times_per_week}</span>}
                    <StreakBadge d={d} checks={checks} color={color}
                      className={`rounded-full px-1.5 py-0.5 text-xs ${on ? "bg-white/70 text-navy" : "bg-surface-muted text-muted"}`} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-3 md:hidden">
          <div className="flex-1"><RhythmDots rhythm={rhythm} t={t} compact /></div>
          {seeMonth}
        </div>
      </div>
      <div className="hidden flex-col justify-center gap-3 border-l border-line pl-5 md:flex">
        <p className="text-sm text-navy"><span className="text-2xl font-bold">{doneCount}</span> <span className="text-muted">of {due.length} today</span></p>
        {bar}
        <RhythmDots rhythm={rhythm} t={t} />
        <div>{seeMonth}</div>
      </div>
    </section>
  );
}

const WD = ["S", "M", "T", "W", "T", "F", "S"];
const field = "min-h-10 w-full rounded-[var(--radius-control)] border border-line bg-white px-3 py-1.5 text-sm text-navy outline-none focus:border-primary";
const label = "mb-1 block text-xs font-semibold text-muted";

/** New or edit. `d` null with `open` = a new discipline. */
export function DisciplineSheet({ d, onClose }: { d: Discipline | null; onClose: () => void }) {
  const { areas } = useAreas();
  const { disciplines } = useDisciplines();
  const id = useId();
  const { ref, error } = useMobileDialog(true, { panel: "card", onClose });
  const [f, setF] = useState(() => ({
    name: d?.name ?? "",
    area_id: (d?.area_id ?? areas[0]?.id ?? null) as string | null,
    role_id: d?.role_id ?? null,
    icon: d?.icon ?? "flame",
    cadence: d?.cadence ?? ("daily" as Discipline["cadence"]),
    days: d?.days ?? [1, 3, 5],
    times_per_week: d?.times_per_week ?? 3,
    smallest: d?.smallest ?? "",
    why: d?.why ?? "",
  }));
  const [picking, setPicking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const area = areas.find((a) => a.id === f.area_id);
  const areaId = f.area_id ?? areas[0]?.id ?? null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const name = f.name.trim();
    if (!name || busy) return;
    if (f.cadence === "days" && !f.days.length) return;
    setBusy(true);
    const row = {
      name, area_id: areaId, role_id: f.role_id, icon: f.icon, cadence: f.cadence,
      days: f.cadence === "days" ? [...f.days].sort() : null,
      times_per_week: f.cadence === "weekly" ? f.times_per_week : null,
      smallest: f.smallest.trim() || null, why: f.why.trim() || null,
    };
    const ok = d
      ? await mutate(db().from("disciplines").update(row).eq("id", d.id))
      : await mutate(db().from("disciplines").insert({ ...row, start_date: today(), sort: Math.max(0, ...disciplines.map((x) => x.sort)) + 1 }));
    setBusy(false);
    if (ok) onClose();
  }
  async function archive() {
    if (d && await mutate(db().from("disciplines").update({ archived_at: new Date().toISOString() }).eq("id", d.id))) onClose();
  }
  async function remove() {
    if (!confirmDelete) return setConfirmDelete(true);
    if (d && await mutate(db().from("disciplines").delete().eq("id", d.id))) onClose();
  }

  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="fixed inset-x-0 bottom-[var(--sheet-bottom,0px)] top-auto m-0 max-h-[var(--sheet-height,90dvh)] w-full max-w-none flex-col overflow-hidden rounded-t-2xl bg-surface p-0 text-text shadow-2xl backdrop:bg-black/40 open:flex md:z-40 md:bottom-auto md:left-auto md:right-6 md:top-20 md:max-h-[calc(100dvh-7rem)] md:w-[28rem] md:rounded-2xl md:border md:border-line">
      <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between border-b border-line px-5 py-3">
          <h2 id={id} className="text-lg font-bold text-navy">{d ? "Edit discipline" : "New discipline"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-surface-muted"><X className="size-5" aria-hidden="true" /></button>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex items-end gap-2">
            <button type="button" onClick={() => setPicking((v) => !v)} aria-label="Icon" aria-expanded={picking}
              className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] border border-line bg-white hover:bg-surface-muted">
              <AreaIcon icon={f.icon} color={area?.color} className="size-5" />
            </button>
            <label className="min-w-0 flex-1"><span className={label}>Name</span>
              <input autoFocus required maxLength={120} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Workout, Scripture, Dev time…" className={field} />
            </label>
          </div>
          {picking && <IconPicker value={f.icon} color={area?.color} label="Discipline icon" onPick={(icon) => { set("icon", icon); setPicking(false); }} />}
          <div className="grid grid-cols-2 gap-3">
            <label><span className={label}>Area</span>
              <select value={areaId ?? ""} onChange={(e) => setF((p) => ({ ...p, area_id: e.target.value || null, role_id: null }))} className={field}>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
            <div><span className={label}>Role (optional)</span>
              <RoleSelect areaId={areaId} value={f.role_id} onChange={(r) => set("role_id", r)} className={field} />
            </div>
          </div>
          <div>
            <span className={label}>How often</span>
            <Segmented full label="How often" value={f.cadence} onChange={(v) => set("cadence", v)} options={CADENCES} />
            {f.cadence === "days" && (
              <div role="group" aria-label="Days" className="mt-2 flex gap-1.5">
                {[1, 2, 3, 4, 5, 6, 0].map((n) => {
                  const on = f.days.includes(n);
                  return (
                    <button key={n} type="button" aria-pressed={on} aria-label={["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][n]}
                      onClick={() => set("days", on ? f.days.filter((x) => x !== n) : [...f.days, n])}
                      className={`h-9 flex-1 rounded-[var(--radius-control)] border text-xs font-semibold ${on ? "border-primary bg-primary-soft text-primary-hover" : "border-line bg-white text-muted"}`}>
                      {WD[n]}
                    </button>
                  );
                })}
              </div>
            )}
            {f.cadence === "weekly" && (
              <>
                <label className="mt-2 flex items-center gap-2 text-sm text-muted">
                  <input type="number" min={1} max={7} value={f.times_per_week} aria-label="Times a week"
                    onChange={(e) => set("times_per_week", Math.min(7, Math.max(1, Number(e.target.value) || 1)))}
                    className="h-10 w-16 rounded-[var(--radius-control)] border border-line bg-white text-center text-sm font-semibold text-navy outline-none focus:border-primary" />
                  times a week, any days
                </label>
                <p className="mt-1 text-xs text-muted">The streak counts weeks where you hit {f.times_per_week}.</p>
              </>
            )}
          </div>
          <label className="block"><span className={label}>Smallest version (optional)</span>
            <input maxLength={200} value={f.smallest} onChange={(e) => set("smallest", e.target.value)} placeholder="One chapter, a 20 min walk…" className={field} />
            <span className="mt-1 block text-xs text-muted">On a hard day, doing this much still checks it off.</span>
          </label>
          <label className="block"><span className={label}>Why it matters (optional)</span>
            <textarea maxLength={2000} rows={2} value={f.why} onChange={(e) => set("why", e.target.value)} className={field} />
          </label>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {d && (
            <>
              <Button variant="ghost" size="sm" onClick={() => void archive()}>Archive</Button>
              <Button variant={confirmDelete ? "danger" : "ghost"} size="sm" onClick={() => void remove()}>{confirmDelete ? "Delete with its history?" : "Delete"}</Button>
            </>
          )}
          <span className="flex-1" />
          <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          <Button type="submit" size="sm" disabled={busy || !f.name.trim()}>Save</Button>
        </footer>
      </form>
    </dialog>
  );
}

/** "New discipline" button and its sheet. */
export function NewDisciplineButton({ compact }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {compact ? (
        <button type="button" onClick={() => setOpen(true)} aria-label="New discipline"
          className="grid size-11 place-items-center rounded-[var(--radius-control)] text-primary hover:bg-primary-soft"><Plus className="size-6" aria-hidden="true" /></button>
      ) : (
        <Button size="sm" onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden="true" />New discipline</Button>
      )}
      {open && <DisciplineSheet d={null} onClose={() => setOpen(false)} />}
    </>
  );
}

export function monthName(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}
export function shiftMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function MonthNav({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const nav = "grid size-9 place-items-center rounded-[var(--radius-control)] border border-line bg-white text-muted hover:text-navy";
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" className={nav} aria-label="Previous month" onClick={() => onChange(shiftMonth(month, -1))}><ChevronLeft className="size-4" aria-hidden="true" /></button>
      <span className="min-w-[9.5rem] text-center text-base font-semibold text-navy">{monthName(month)}</span>
      <button type="button" className={nav} aria-label="Next month" onClick={() => onChange(shiftMonth(month, 1))}><ChevronRight className="size-4" aria-hidden="true" /></button>
    </div>
  );
}

