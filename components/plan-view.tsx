"use client";

// "My plan": once every Must has a date, the project opens here. The result, where you are, what's next, and the
// parts in order with each action's what, when, how and a way to track it. Bigger changes go through Edit plan.
import Link from "next/link";
import { completeItem, undoItemCompletion } from "@/lib/data";
import { EMPTY, ruleOf, setCheck, useDisciplineChecks, useDisciplines } from "@/lib/disciplines";
import { dayState, streak } from "@/lib/streaks";
import { today as todayIso } from "@/lib/dates";
import { orderPlan } from "@/lib/sequence";
import { howText, lastWeek, monthDay, pace, partRange, timeLeft, upNext, whenText } from "@/lib/plan-view";
import type { Discipline, Item, Project } from "@/lib/types";

const isMust = (i: Item) => !i.idea && !i.maybe;
const card = "rounded-xl border border-[var(--line)] bg-white p-4 md:p-5";
const kicker = "text-xs font-bold uppercase tracking-wider text-[var(--muted)]";
const chip = "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold";

export function PlanView({ project, result, items, onEdit }: {
  project: Pick<Project, "id" | "chunk_order" | "finish_date" | "start_date" | "created_at">;
  result: string;
  items: Item[];
  onEdit: () => void;
}) {
  const today = todayIso();
  const { disciplines } = useDisciplines();
  const checks = useDisciplineChecks();
  const musts = items.filter(isMust);
  const done = musts.filter((i) => i.done_at).length;
  const start = project.start_date ?? project.created_at.slice(0, 10);
  const p = pace(start, project.finish_date, today, done, musts.length);
  const plan = orderPlan(musts, project.chunk_order);
  const parts = plan.chunks.filter((c) => c.items.length > 0);
  const next = upNext(musts.filter((i) => !i.spec?.discipline_id));
  const maybes = items.filter((i) => !i.idea && i.maybe && !i.done_at).length;
  const discOf = (i: Item) => (i.spec?.discipline_id ? disciplines.find((d) => d.id === i.spec!.discipline_id) : undefined);
  // The best streak among the project's practices, for the top card.
  const best = musts.map(discOf).filter((d): d is Discipline => !!d)
    .map((d) => ({ d, s: streak(ruleOf(d), checks.get(d.id) ?? EMPTY, today) }))
    .sort((a, b) => b.s.current - a.s.current)[0];
  const current = parts.findIndex((c) => !c.done);

  return (
    <div className="space-y-4" data-testid="plan-view">
      <section aria-label="The result" className={card}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className={kicker}>The result</p>
            <p className="mt-1 text-lg font-semibold leading-7 tracking-tight text-[var(--navy)] md:text-xl">{result}</p>
          </div>
          <button type="button" onClick={onEdit} className="min-h-9 shrink-0 rounded-lg border border-[var(--line)] bg-white px-3 text-xs font-semibold text-[var(--navy)] hover:border-[var(--primary)]">
            ✎ Edit plan
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
          {project.finish_date && <Stat big={monthDay(project.finish_date)} small={`By when · ${timeLeft(project.finish_date, today)}`} />}
          <Stat big={`${done} of ${musts.length}`} small="Musts done" />
          {best && best.s.current > 0 && <Stat big={`${best.s.current} ${best.s.unit}${best.s.current === 1 ? "" : "s"}`} small={`${best.d.name} streak`} />}
          {p && (
            <span className={`${chip} ${p.status === "behind" ? "bg-[var(--warning-bg,#FFF6DC)] text-[var(--warning,#8A5A00)]" : "bg-[var(--success-bg)] text-[var(--success)]"}`}>
              {p.status === "ahead" ? "Ahead of pace" : p.status === "on" ? "On pace" : "Behind pace"}
            </span>
          )}
        </div>
        <div className="relative mt-3 h-2 rounded-full bg-[var(--primary-soft)]" role="img"
          aria-label={p ? `${p.actual}% of musts done; ${p.expected}% of the time to your by-when date has passed` : `${done} of ${musts.length} musts done`}>
          <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${musts.length ? Math.round((done / musts.length) * 100) : 0}%` }} />
          {p && <span className="absolute -top-1 -bottom-1 w-0.5 bg-[var(--navy)]" style={{ left: `${p.expected}%` }} />}
        </div>
        {p && project.finish_date && (
          <div className="mt-1.5 flex justify-between gap-2 text-[11px] text-[var(--muted)]">
            <span>Started {monthDay(start)}</span><span>▲ where you should be today</span><span>{monthDay(project.finish_date)}</span>
          </div>
        )}
      </section>

      {next.length > 0 && (
        <section aria-labelledby="plan-up-next" className={card}>
          <h2 id="plan-up-next" className={kicker}>Up next</h2>
          <ul className="mt-2 space-y-2">
            {next.map((i) => (
              <li key={i.id} className="flex items-center gap-3 rounded-lg border border-[var(--line)] px-3 py-2.5">
                <Check item={i} />
                <span className="min-w-0 flex-1 text-sm text-[var(--navy)]">{i.title}</span>
                <span className={`shrink-0 text-xs font-semibold ${i.due_date! < today ? "text-[var(--danger)]" : "text-[var(--primary)]"}`}>{whenText(i, today)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="plan-in-order" className={card}>
        <h2 id="plan-in-order" className={kicker}>The plan · in order</h2>
        {parts.length === 0 && <p className="mt-2 text-sm text-[var(--muted)]">No musts yet. Use Edit plan to add some.</p>}
        {parts.map((c, n) => {
          const range = partRange(c.items);
          const state = c.done ? "done" : n === current ? "now" : plan.blocked.has(c.name) ? "waits" : "later";
          return (
            <div key={c.name || "other"} className="mt-5 first-of-type:mt-3" aria-label={`Part ${n + 1}: ${c.name || "Other"}`} role="group">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${state === "done" ? "bg-[var(--success)]" : state === "now" ? "bg-[var(--navy)]" : "bg-[#B7C4D0]"}`}>
                  {state === "done" ? "✓" : n + 1}
                </span>
                <h3 className="text-[15px] font-semibold text-[var(--navy)]">{c.name || "Other"}</h3>
                {state === "now" && <span className={`${chip} bg-[var(--primary-soft)] text-[var(--primary)]`}>Now</span>}
                {state === "waits" && <span className={`${chip} bg-[#FFF6DC] text-[#8A5A00]`}>Starts after {c.waits_on.join(", ")}</span>}
                {state === "done" && <span className={`${chip} bg-[var(--success-bg)] text-[var(--success)]`}>Done</span>}
                {range && <span className="ml-auto text-xs text-[var(--muted)]">{range.from === range.to ? monthDay(range.from) : `${monthDay(range.from)} – ${monthDay(range.to)}`}</span>}
              </div>
              {c.done_when && <p className="mt-1 text-[13px] text-[var(--muted)] md:ml-9">Done when: {c.done_when}</p>}
              <table className="mt-2 w-full border-collapse text-sm max-md:block">
                <thead className="max-md:hidden">
                  <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    <th className="w-[34%] px-2 pb-1.5 font-bold">What</th><th className="w-[20%] px-2 pb-1.5 font-bold">When</th>
                    <th className="px-2 pb-1.5 font-bold">How</th><th className="w-[19%] px-2 pb-1.5 font-bold">Track</th>
                  </tr>
                </thead>
                <tbody className="max-md:block">
                  {c.items.map((i) => {
                    const d = discOf(i);
                    return (
                      <tr key={i.id} className="border-t border-[var(--line)] align-top max-md:block max-md:py-2.5">
                        <td className={`px-2 py-2.5 max-md:block max-md:p-0 ${i.done_at ? "text-[var(--muted)] line-through" : "font-semibold text-[var(--navy)]"}`}>{i.title}</td>
                        <td className={`whitespace-nowrap px-2 py-2.5 text-[13px] font-semibold max-md:block max-md:p-0 ${i.done_at ? "text-[var(--muted)]" : "text-[var(--primary)]"}`}>{whenText(i, today)}</td>
                        <td className="px-2 py-2.5 text-[12.5px] leading-5 text-[var(--muted)] max-md:block max-md:p-0">{howText(i).join(" · ")}</td>
                        <td className="px-2 py-2.5 max-md:block max-md:px-0 max-md:pt-1.5 max-md:pb-0">
                          {d ? <Streak d={d} item={i} checks={checks.get(d.id)} today={today} /> : <Check item={i} />}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </section>

      <section aria-label="Maybes" className={`${card} flex flex-wrap items-center justify-between gap-3`}>
        <p className="text-[13px] text-[var(--muted)]">
          {maybes ? `${maybes} maybe${maybes === 1 ? "" : "s"} on the shelf · reviewed each week` : "No maybes on the shelf"}
        </p>
        {maybes > 0 && (
          <Link href="/review?step=5" className="min-h-9 rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-xs font-semibold text-[var(--navy)] hover:border-[var(--primary)]">See maybes</Link>
        )}
      </section>
    </div>
  );
}

function Stat({ big, small }: { big: string; small: string }) {
  return (
    <div>
      <p className="text-xl font-semibold leading-6 text-[var(--navy)]">{big}</p>
      <p className="text-xs text-[var(--muted)]">{small}</p>
    </div>
  );
}

/** Tick an action off (a repeating one moves to its next date); untick a done one. */
function Check({ item }: { item: Item }) {
  return (
    <input type="checkbox" checked={!!item.done_at} aria-label={`${item.done_at ? "Reopen" : "Mark"} ${item.title}${item.done_at ? "" : " done"}`}
      onChange={() => void (item.done_at ? undoItemCompletion(item.id) : completeItem(item.id))}
      className="size-[18px] shrink-0 cursor-pointer accent-[var(--success)]" />
  );
}

/** A practice tracked as a Discipline: the last seven days, today tappable, and the streak toward its goal. */
function Streak({ d, item, checks, today }: { d: Discipline; item: Item; checks?: ReadonlyMap<string, "done" | "excused">; today: string }) {
  const rule = ruleOf(d);
  const c = checks ?? EMPTY;
  const s = streak(rule, c, today);
  const target = d.target_days ?? item.spec?.target_days ?? null;
  const doneToday = c.get(today) === "done";
  return (
    <div>
      <div className="flex items-center gap-[3px]">
        {lastWeek(today).map((day) => {
          const st = dayState(rule, c, day, today);
          const tone = st === "done" ? "bg-[var(--success)]" : st === "missed" ? "bg-[#F3C7C7]" : st === "excused" ? "bg-[#C9D6E2]" : "bg-[#E6ECF1]";
          return day === today ? (
            <button key={day} type="button" onClick={() => void setCheck(d, today, doneToday ? null : "done")}
              aria-label={doneToday ? `Undo today for ${item.title}` : `Mark today done for ${item.title}`} aria-pressed={doneToday}
              className={`size-[14px] rounded-[4px] ring-1 ring-[var(--navy)]/40 ${tone}`} />
          ) : <span key={day} className={`size-[11px] rounded-[3px] ${tone}`} title={`${day}: ${st}`} />;
        })}
      </div>
      <p className="mt-1 text-[11.5px] font-semibold text-[var(--success)]">
        {s.current} {s.unit}{s.current === 1 ? "" : "s"} streak{target ? ` · goal ${target}` : ""}
      </p>
    </div>
  );
}
