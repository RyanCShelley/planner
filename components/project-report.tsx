"use client";

import { paragraphs, type ReportProject } from "@/lib/coach";
import { addDays, today } from "@/lib/dates";
import { lastFiveWeeks, paceRead, timeUsed, weekStates } from "@/lib/pacing";
import { windowLabel } from "@/lib/when";
import { fmtDate } from "./plan-ui";

const pill = "shrink-0 rounded-md px-2 py-0.5 text-[11px]";
const card = "rounded-xl border border-[var(--line)] bg-white p-4 break-inside-avoid print:rounded-none print:border-0 print:border-b print:px-0";
const eyebrow = "text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]";

/**
 * A read-only report of one project: why, goal, progress and pace, milestones with their actions, and recent work.
 * The coach page and the PDF export both use it, so the two always match. Notes are never shown.
 */
export function ProjectReport({ project: p }: { project: ReportProject }) {
  const t = today();
  const done = p.actions.filter((a) => a.done_at).length;
  const pct = p.actions.length ? Math.round((done / p.actions.length) * 100) : 0;
  const msDone = p.milestones.filter((m) => m.done_at).length;
  const start = p.start_date ?? p.goal?.start_date ?? p.created_at.slice(0, 10);
  const used = timeUsed(start, p.finish_date, t);
  const pace = paceRead(msDone, p.milestones.length, used);
  const loose = p.actions.filter((a) => !a.milestone_id || !p.milestones.some((m) => m.id === a.milestone_id));
  const weekAgo = addDays(t, -6);
  const recent = p.completions.filter((c) => c.title && c.completed_at.slice(0, 10) >= weekAgo);
  const target = p.goal?.weekly_target ?? null;
  const weeks = target ? weekStates(lastFiveWeeks(t), p.completions.map((c) => c.completed_at), target, new Set(p.freezes), t) : [];
  const why = paragraphs(p.purpose);
  const meta = [p.area, p.start_date || p.finish_date ? `${p.start_date ? fmtDate(p.start_date) : "…"} → ${p.finish_date ? fmtDate(p.finish_date) : "no target"}` : null, cap(p.status)]
    .filter(Boolean).join(" · ");

  return (
    <article aria-label={p.title} className="space-y-4 break-before-page first:break-before-auto">
      <header>
        <p className={eyebrow}>{meta}</p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--navy)]">{p.title}</h2>
      </header>

      <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">
        <section className={card}>
          <h3 className={`${eyebrow} mb-1.5`}>Goal</h3>
          <p className="text-[15px] font-medium leading-6 text-[var(--navy)]">{p.goal?.goal ?? "No goal written yet."}</p>
        </section>
        <section className={card}>
          <h3 className={`${eyebrow} mb-1.5`}>Why it matters</h3>
          {why.length ? why.map((line, i) => <p key={i} className="text-sm leading-6 text-[var(--text)]">{line}</p>)
            : <p className="text-sm text-[var(--muted)]">No purpose written yet.</p>}
        </section>
      </div>

      <section className={card} aria-label="Where it stands">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-[var(--navy)]">Where it stands</span>
          <span className="font-semibold text-[var(--primary)]">
            {done} of {p.actions.length} actions ({pct}%)
            {p.milestones.length > 0 && <> · {msDone} of {p.milestones.length} milestones</>}
            {used !== null && <> · {Math.round(used * 100)}% of the time used</>}
            {pace && pace !== "No target date" && <> · <span className={pace === "Behind pace" ? "text-[var(--danger)]" : "text-[var(--success)]"}>{pace}</span></>}
          </span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-[var(--primary-soft)] print:border print:border-[var(--line)]">
          <div className="h-full rounded-full bg-[var(--primary)] print:[print-color-adjust:exact]" style={{ width: `${pct}%` }} />
        </div>
      </section>

      <section className={card} aria-label="Milestones">
        <h3 className="mb-2 text-base font-semibold text-[var(--navy)]">Milestones</h3>
        {p.milestones.length === 0 && <p className="text-sm text-[var(--muted)]">No milestones yet.</p>}
        <ul className="space-y-2">
          {p.milestones.map((m) => {
            const acts = p.actions.filter((a) => a.milestone_id === m.id);
            const actsDone = acts.filter((a) => a.done_at).length;
            return (
              <li key={m.id} aria-label={m.title} className="break-inside-avoid overflow-hidden rounded-xl border border-[var(--line)]">
                <div className="flex flex-wrap items-center gap-2 bg-[var(--bg)] px-3 py-2">
                  <Tick done={!!m.done_at} />
                  <span className="min-w-[8rem] flex-1 text-sm font-semibold text-[var(--navy)]">{m.title}</span>
                  {acts.length > 0 && <span className={`${pill} ${actsDone === acts.length ? "bg-[var(--success-bg)] font-semibold text-[var(--success)]" : "bg-[var(--primary-soft)] text-[var(--muted)]"}`}>{actsDone}/{acts.length} actions</span>}
                  {m.done_at ? <span className={`${pill} bg-[var(--success-bg)] font-semibold text-[var(--success)]`}>Done {fmtDate(m.done_at.slice(0, 10))}</span>
                    : m.due_date && <span className={`${pill} ${m.due_date < t ? "bg-[var(--danger-bg)] text-[var(--danger)]" : "bg-[var(--primary-soft)] text-[var(--muted)]"}`}>due {fmtDate(m.due_date)}{m.due_date < t ? " · overdue" : ""}</span>}
                </div>
                {acts.length > 0 && <ul className="divide-y divide-[var(--line)]">{acts.map((a) => <ActionLine key={a.id} a={a} t={t} />)}</ul>}
              </li>
            );
          })}
        </ul>
        {loose.length > 0 && (
          <>
            <h4 className={`${eyebrow} mb-1 mt-4`}>{p.milestones.length ? "Not on a milestone" : "Actions"}</h4>
            <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
              {loose.map((a) => <ActionLine key={a.id} a={a} t={t} chunk />)}
            </ul>
          </>
        )}
      </section>

      <section className={card} aria-label="Recent work">
        <h3 className="mb-2 text-base font-semibold text-[var(--navy)]">Last 7 days</h3>
        {recent.length ? (
          <ul className="space-y-1 text-sm">
            {recent.map((c, i) => <li key={i}>✓ {c.title} <span className="text-[var(--muted)]">· {fmtDate(c.completed_at.slice(0, 10))}</span></li>)}
          </ul>
        ) : <p className="text-sm text-[var(--muted)]">Nothing finished on this project in the last 7 days.</p>}
        {target && (
          <>
            <h4 className={`${eyebrow} mb-1.5 mt-4`}>Weekly rhythm · target {target} a week</h4>
            <ol className="grid grid-cols-5 gap-2">
              {weeks.map((w) => (
                <li key={w.start} aria-label={`Week of ${fmtDate(w.start)}: ${w.state}`}
                  className={`rounded-lg border p-2 text-xs ${w.state === "on target" ? "border-[var(--primary)] bg-[var(--primary-soft)]" : "border-[var(--line)]"}`}>
                  <span className="block text-[var(--muted)]">{fmtDate(w.start)}</span>
                  <span className="block text-sm font-semibold">{w.count}/{target}</span>
                  <span className="capitalize">{w.state}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </article>
  );
}

function ActionLine({ a, t, chunk }: { a: ReportProject["actions"][number]; t: string; chunk?: boolean }) {
  const overdue = !a.done_at && !a.due_window && !!a.due_date && a.due_date < t;
  const date = a.due_date ? (a.due_window ? windowLabel(a.due_window, a.due_date) : fmtDate(a.due_date)) : null;
  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
      <Tick done={!!a.done_at} />
      <span className={`min-w-0 flex-1 ${a.done_at ? "text-[var(--muted)] line-through" : "text-[var(--text)]"}`}>{a.title}</span>
      {chunk && a.chunk && <span className={`${pill} bg-[var(--surface-muted)] text-[var(--muted)]`}>{a.chunk}</span>}
      {a.done_at ? <span className={`${pill} text-[var(--muted)]`}>done {fmtDate(a.done_at.slice(0, 10))}</span>
        : date && <span className={`${pill} ${overdue ? "bg-[var(--danger-bg)] text-[var(--danger)]" : "bg-[var(--primary-soft)] text-[var(--muted)]"}`}>{date}{overdue ? " · overdue" : ""}</span>}
    </li>
  );
}

function Tick({ done }: { done: boolean }) {
  return (
    <span role="img" aria-label={done ? "Done" : "Not done"}
      className={`grid size-4 shrink-0 place-items-center rounded border text-[10px] font-bold leading-none ${done ? "border-[var(--primary)] bg-[var(--primary)] text-white print:[print-color-adjust:exact]" : "border-[var(--line-strong)] bg-white"}`}>
      {done ? "✓" : ""}
    </span>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
