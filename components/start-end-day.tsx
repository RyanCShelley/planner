"use client";

// Start the day and End the day (Ryan's "HELM Fix" deck, 2026-12-15).
// Start: read the Life Plan, devotional, personal development, look over today, then the first focus block.
// End (4 PM weekdays): what got done, decide what didn't, tomorrow's first focus, check in on the core four and
// today's value, then the shift to family time.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Moon, Sunrise, X } from "lucide-react";
import { completeItem, db, mutate, pickForDay, saveCheckin, saveUserSettings, useAreas, useCheckins, useCompletedItems, useDayPicks, useUserSettings } from "@/lib/data";
import { addDays, nextMonday, today } from "@/lib/dates";
import { deleteTask } from "@/lib/task-moves";
import { isWeekday } from "@/lib/today";
import { valueOfDay } from "@/lib/deck";
import { AreaIcon } from "@/lib/icons";
import type { Item, StartStep } from "@/lib/types";
import { EditText } from "./plan-ui";
import { PromptSettings } from "./prompt-settings";
import { useDeckToday } from "./life-deck";

// Devotional and Personal development open today's page in their notebook; saving an answer ticks the step.
const STEPS: { key: StartStep; label: string; sub: string; write?: string }[] = [
  { key: "devotional", label: "Devotional", sub: "Read, then write today's page", write: "devotional" },
  { key: "growth", label: "Personal development", sub: "Read, listen or practice", write: "growth" },
  { key: "review", label: "Look over today", sub: "Today's tasks and Today's top 3" },
];

/** The morning checklist on the hub: four steps, with the first focus block pinned to the bottom of the card. */
export function StartDay({ onPlayDeck }: { onPlayDeck: () => void }) {
  const { day, checkin } = useDeckToday();
  const settings = useUserSettings();
  const done = new Set(checkin?.start_done ?? []);
  const read = !!checkin?.deck_read_at;
  const count = Number(read) + STEPS.filter((s) => done.has(s.key)).length;
  const total = STEPS.length + 1;
  const toggle = (key: StartStep) =>
    void saveCheckin(day, { start_done: done.has(key) ? [...done].filter((k) => k !== key) : [...done, key] });
  const weekday = isWeekday(day);
  const started = count === total;

  return (
    <section aria-labelledby="start-day" className="flex h-full flex-col overflow-hidden rounded-[var(--radius-panel)] border border-line bg-white">
      <div className="px-4 pt-3.5">
        <div className="flex items-center justify-between">
          <h2 id="start-day" className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
            <Sunrise className="size-4 text-primary" aria-hidden="true" />Start the day
          </h2>
          {started
            ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-success"><Check className="size-3.5" aria-hidden="true" />Day started</span>
            : <span className="text-xs text-muted">{count} of {total}</span>}
        </div>
        <div className="mt-2 flex gap-1" aria-hidden="true">
          {Array.from({ length: total }, (_, n) => <span key={n} className={`h-1 flex-1 rounded-full ${n < count ? "bg-primary" : "bg-line"}`} />)}
        </div>
      </div>
      <ul className="mt-1 flex-1 divide-y divide-[var(--surface-muted)] px-4 pb-2">
        <li className="flex min-h-14 items-center gap-3">
          <input type="checkbox" checked={read} readOnly onClick={(e) => { e.preventDefault(); if (!read) onPlayDeck(); }}
            aria-label="Read my Life Plan" className="size-5 accent-[var(--primary)]" />
          <span className="min-w-0 flex-1">
            <span className={`block text-sm font-semibold ${read ? "text-muted line-through" : "text-navy"}`}>Read my Life Plan</span>
            <span className="block text-xs text-muted">Today&apos;s stack, about a minute</span>
          </span>
          {!read && <button type="button" onClick={onPlayDeck} className="rounded-[var(--radius-control)] border border-line px-2.5 py-1 text-xs font-semibold text-navy hover:bg-surface-muted">Play</button>}
        </li>
        {STEPS.map((s) => (
          <li key={s.key}>
            <label className="flex min-h-14 cursor-pointer items-center gap-3">
              <input type="checkbox" checked={done.has(s.key)} onChange={() => toggle(s.key)} aria-label={s.label} className="size-5 accent-[var(--primary)]" />
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-semibold ${done.has(s.key) ? "text-muted line-through" : "text-navy"}`}>{s.label}</span>
                <span className="block text-xs text-muted">{s.sub}</span>
              </span>
              {s.write && !done.has(s.key) && (
                <Link href={`/notebooks?write=${s.write}`} aria-label={`Write ${s.label}`}
                  className="rounded-[var(--radius-control)] bg-primary px-2.5 py-1 text-xs font-semibold text-white hover:bg-primary-hover">Write</Link>
              )}
            </label>
          </li>
        ))}
      </ul>
      {weekday && (
        <div className="mt-auto border-t border-[#D5E5F7] bg-primary-soft px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-primary">First Focus Block</p>
          <EditText value={settings?.first_focus ?? "Email batch, then clock into Teamwork"} label="First focus block"
            onSave={(v) => v.trim() && void saveUserSettings({ first_focus: v.trim().slice(0, 120) })}
            className="mt-0.5 w-full bg-transparent text-base font-semibold text-navy outline-none focus:rounded focus:ring-1 focus:ring-primary md:text-sm" />
        </div>
      )}
    </section>
  );
}

const STEP_SUMMARY = ["Wins", "Decide open tasks", "Tomorrow's first focus", "Core 4"];

const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** The foot of Today: the evening Daily Review (End the day). One quiet line until it is due, then the full card. */
export function DailyReviewCard({ onOpen }: { onOpen: () => void }) {
  const day = today();
  const { checkins } = useCheckins(day);
  const checkin = checkins.find((c) => c.day === day) ?? null;
  const settings = useUserSettings();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const at = settings?.evening_time ?? "16:00";
  const [h, m] = at.split(":").map(Number);
  const weekday = isWeekday(day);
  const closed = !!checkin?.closed_at;
  const due = weekday && !closed && now.getHours() * 60 + now.getMinutes() >= h * 60 + m;
  if (!due)
    return (
      <section aria-labelledby="daily-review" className="flex min-h-14 items-center gap-3 rounded-[18px] border border-line bg-white px-4">
        <Moon className="size-[18px] shrink-0 text-muted" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="daily-review" className="text-[13px] font-bold text-navy">Daily Review</h2>
          <p className="text-[11px] text-muted">{closed ? "✓ Day closed" : weekday ? `Weekdays at ${clock(at)}` : "Weekends are off. Open it anytime."}</p>
        </div>
        <button type="button" onClick={onOpen} aria-label={closed ? "Open Daily Review again" : "Start Daily Review"} className="min-h-11 px-2 text-[13px] font-semibold text-primary">Open</button>
      </section>
    );
  return (
    <section aria-labelledby="daily-review"
      className="rounded-[18px] border border-[#F2D9A8] bg-gradient-to-r from-[#FFF6DB] to-[#FBEDE6] p-4 xl:flex xl:items-center xl:gap-5 xl:p-5">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-card)] bg-white/70 text-[var(--idea)]">
          <Moon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 id="daily-review" className="text-[15px] font-semibold text-navy">Daily Review</h2>
            <span className="text-xs text-muted">
              Due now · Weekdays at {clock(at)}
            </span>
          </div>
          <ol className="mt-2 flex flex-wrap gap-1.5">
            {STEP_SUMMARY.map((s, n) => (
              <li key={s} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-xs text-navy">
                <span className="grid size-4 place-items-center rounded-full bg-surface-muted text-[10px] font-bold text-muted">{n + 1}</span>{s}
              </li>
            ))}
          </ol>
        </div>
      </div>
      <button type="button" onClick={onOpen}
        className="mt-3 h-11 w-full shrink-0 rounded-[var(--radius-control)] bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover xl:mt-0 xl:w-auto">
        Start Daily Review →
      </button>
    </section>
  );
}

type Decision = "tomorrow" | "next week" | "undated" | "dropped" | "done";

/** The End the day flow, full screen on iPhone and a large panel on the Mac. */
export function EndDay({ open, openItems, onClose }: { open: boolean; openItems: Item[]; onClose: () => void }) {
  const t = today();
  const tomorrow = addDays(t, 1);
  const { checkin, values } = useDeckToday();
  const { areas } = useAreas();
  const { items: doneToday } = useCompletedItems(t);
  const picks = useDayPicks(t);
  const tomorrowPicks = useDayPicks(tomorrow);
  const [step, setStep] = useState(0);
  const [decided, setDecided] = useState<Record<string, Decision>>({});
  const [left, setLeft] = useState<Item[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setStep(0);
      setDecided({});
      // The list is fixed when the flow opens, so decided rows stay visible with their tag.
      setLeft([...new Map(openItems.map((i) => [i.id, i])).values()].sort((a, b) => (a.pick_rank ?? 9) - (b.pick_rank ?? 9)));
      setFocusId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // Opened from the 4 PM push, the flow can open before today's tasks load: add late arrivals, never drop a row.
  const openKey = openItems.map((i) => i.id).join(",");
  useEffect(() => {
    if (!open) return;
    setLeft((cur) => {
      const fresh = [...new Map(openItems.map((i) => [i.id, i])).values()].filter((i) => !cur.some((c) => c.id === i.id));
      return fresh.length ? [...cur, ...fresh].sort((a, b) => (a.pick_rank ?? 9) - (b.pick_rank ?? 9)) : cur;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, openKey]);
  const value = valueOfDay(values, t, checkin?.value_id);
  const core = useMemo(() => areas.filter((a) => a.name !== "General").slice(0, 4), [areas]);
  const candidates = useMemo(() => {
    const moved = left.filter((i) => decided[i.id] === "tomorrow");
    return [...tomorrowPicks.filter((p) => !p.done_at), ...moved.filter((i) => !tomorrowPicks.some((p) => p.id === i.id))];
  }, [left, decided, tomorrowPicks]);

  if (!open) return null;

  async function decide(item: Item, d: Decision) {
    const clear = { picked_for: null, pick_rank: null, block_id: null, due_time: null };
    const ok = d === "done" ? (await completeItem(item.id), true)
      : d === "dropped" ? (deleteTask(item), true)
      : await mutate(db().from("items").update({ ...clear, due_date: d === "tomorrow" ? tomorrow : d === "next week" ? nextMonday(t) : null }).eq("id", item.id));
    if (ok) setDecided((cur) => ({ ...cur, [item.id]: d }));
  }
  // The first focus is #1 of tomorrow's three: pick it, then swap it with whatever held #1.
  async function chooseFocus(item: Item) {
    const set = (id: string, rank: number | null) =>
      mutate(db().from("items").update(rank ? { picked_for: tomorrow, pick_rank: rank } : { picked_for: null, pick_rank: null }).eq("id", id));
    const already = tomorrowPicks.find((p) => p.id === item.id);
    if (!already && !(await pickForDay({ ...item, due_date: tomorrow }, tomorrow, tomorrowPicks))) return;
    const taken = new Set(tomorrowPicks.filter((p) => p.id !== item.id).map((p) => p.pick_rank));
    const rank = already?.pick_rank ?? [1, 2, 3].find((n) => !taken.has(n))!;
    const first = tomorrowPicks.find((p) => p.pick_rank === 1 && p.id !== item.id);
    if (rank !== 1 && first && !((await set(first.id, null)) && (await set(item.id, 1)) && (await set(first.id, rank)))) return;
    setFocusId(item.id);
  }
  async function finish() {
    if (await saveCheckin(t, { closed_at: new Date().toISOString() })) onClose();
  }
  const rate = (areaId: string, r: 1 | 2 | 3) => void saveCheckin(t, { area_ratings: { ...(checkin?.area_ratings ?? {}), [areaId]: r } });
  const focus = candidates.find((i) => i.id === focusId) ?? tomorrowPicks.find((p) => p.pick_rank === 1 && !p.done_at);
  const undecided = left.filter((i) => !decided[i.id]).length;
  const btn = "min-h-9 whitespace-nowrap rounded-lg border border-line bg-white px-1 text-[11px] font-semibold text-navy hover:border-primary sm:px-2.5 sm:text-xs";
  const primary = "h-12 w-full rounded-xl bg-primary text-sm font-semibold text-white disabled:opacity-40";
  const title = ["What got done", "Tomorrow's first focus", "Check in", ""][step];

  if (step === 3)
    return (
      <div role="dialog" aria-modal="true" aria-label="Day closed" className="fixed inset-0 z-[70] flex items-center justify-center bg-navy/80 backdrop-blur-sm">
        <div className="flex h-full w-full flex-col text-white lg:h-[min(780px,92vh)] lg:w-[430px] lg:rounded-3xl" style={{ background: "linear-gradient(180deg, #123A57, #0B2436 55%, #1E1430)" }}>
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <span className="text-5xl" aria-hidden="true">🌅</span>
            <p className="mt-4 text-3xl font-bold">Day closed.</p>
            {focus && <p className="mt-4 text-lg">Tomorrow starts with<br /><b>{focus.title}</b></p>}
            <p className="mt-8 text-base opacity-85">Work is done. Family time is 5 to 9.<br />Be all there.</p>
          </div>
          <div className="space-y-2.5 px-5 pb-[max(28px,env(safe-area-inset-bottom))]">
            <Link href="/celebrate" onClick={() => void finish()} className="flex h-12 items-center justify-center rounded-full border border-white/30 bg-white/10 text-sm font-semibold">Log a win from today</Link>
            <button type="button" onClick={() => void finish()} className="h-12 w-full rounded-full bg-primary text-sm font-semibold">Done</button>
          </div>
        </div>
      </div>
    );

  return (
    <div role="dialog" aria-modal="true" aria-label="End the day" className="fixed inset-0 z-[70] flex items-center justify-center bg-navy/40 lg:p-6">
      <div className="flex h-full w-full flex-col bg-bg lg:h-auto lg:max-h-[92vh] lg:w-[520px] lg:rounded-3xl lg:shadow-2xl">
        <div className="flex items-center gap-2 px-4 pb-1 pt-[max(16px,env(safe-area-inset-top))]">
          <p className="text-xs text-muted">End the day · {step + 1} of 3</p>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid size-9 place-items-center rounded-full text-muted hover:bg-surface-muted"><X className="size-5" aria-hidden="true" /></button>
        </div>
        <div className="flex gap-1 px-4" aria-hidden="true">
          {[0, 1, 2].map((n) => <span key={n} className={`h-1 flex-1 rounded-full ${n <= step ? "bg-primary" : "bg-line"}`} />)}
        </div>
        <h2 className="px-4 pt-3 text-2xl font-semibold tracking-tight text-navy">{title}</h2>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {step === 0 && (
            <>
              <section aria-label="Done today" className="rounded-2xl border border-line bg-white p-4 text-center">
                <p className="text-5xl font-extrabold tracking-tight text-success">{doneToday.length}</p>
                <p className="text-xs text-muted">done today{picks.length ? ` · ${picks.filter((p) => p.done_at).length} of Today's top 3` : ""}</p>
                {doneToday.length > 0 && (
                  <ul className="mt-2 divide-y divide-[var(--surface-muted)] text-left text-sm text-navy">
                    {doneToday.slice(0, 4).map((i) => <li key={i.id} className="flex items-center gap-2 py-2"><Check className="size-4 text-success" aria-hidden="true" />{i.title}</li>)}
                    {doneToday.length > 4 && <li className="py-2 text-xs text-muted">+ {doneToday.length - 4} more</li>}
                  </ul>
                )}
              </section>
              <section aria-label="Didn't get to" className="rounded-2xl border border-line bg-white p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Didn&apos;t get to</p>
                {left.length === 0 ? <p className="mt-1 text-sm text-muted">Nothing left open today. Well done.</p> : (
                  <>
                    <p className="mt-0.5 text-xs text-muted">Decide each one; nothing rolls over on its own.</p>
                    <ul className="mt-1 divide-y divide-[var(--surface-muted)]">
                      {left.map((i) => (
                        <li key={i.id} className="py-2.5">
                          <div className="flex items-center gap-2">
                            <span className={`min-w-0 flex-1 text-sm font-semibold ${decided[i.id] ? "text-muted" : "text-navy"}`}>{i.title}</span>
                            {decided[i.id] && <span className="shrink-0 rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted">{decided[i.id] === "done" ? "✓ Done" : decided[i.id] === "dropped" ? "Dropped" : `→ ${decided[i.id] === "undated" ? "No date" : decided[i.id] === "tomorrow" ? "Tomorrow" : "Next week"}`}</span>}
                          </div>
                          {!decided[i.id] && (
                            <div className="mt-1.5 grid grid-cols-5 gap-1 sm:flex sm:flex-wrap sm:gap-1.5" role="group" aria-label={`Decide ${i.title}`}>
                              <button type="button" className={btn} onClick={() => void decide(i, "done")}>Done</button>
                              <button type="button" className={btn} onClick={() => void decide(i, "tomorrow")}>Tomorrow</button>
                              <button type="button" className={btn} onClick={() => void decide(i, "next week")}>Next week</button>
                              <button type="button" className={btn} onClick={() => void decide(i, "undated")}>No date</button>
                              <button type="button" className={`${btn} text-danger`} onClick={() => void decide(i, "dropped")}>Drop</button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
              <details className="rounded-2xl border border-line bg-white px-4 py-2 text-sm">
                <summary className="cursor-pointer py-1 text-xs font-semibold text-muted">Notification times</summary>
                <PromptSettings />
              </details>
            </>
          )}

          {step === 1 && (
            <section aria-label="Tomorrow's first focus" className="rounded-2xl border border-line bg-white p-4">
              <p className="text-sm text-muted">One thing tomorrow starts with. It becomes the first of tomorrow&apos;s three.</p>
              {candidates.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing is planned for tomorrow yet. You can pick it in the morning.</p> : (
                <ul className="mt-2 space-y-1.5" role="radiogroup" aria-label="First focus">
                  {candidates.map((i) => {
                    const on = focus?.id === i.id;
                    return (
                      <li key={i.id}>
                        <button type="button" role="radio" aria-checked={on} onClick={() => void chooseFocus(i)}
                          className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 text-left text-sm ${on ? "border-primary bg-primary-soft font-semibold text-navy" : "border-line text-navy"}`}>
                          <span className={`grid size-5 shrink-0 place-items-center rounded-full border ${on ? "border-primary bg-primary text-white" : "border-line-strong"}`}>{on && <Check className="size-3" aria-hidden="true" />}</span>
                          {i.title}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {step === 2 && (
            <>
              <section aria-label="Core four today" className="rounded-2xl border border-line bg-white p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Core four today</p>
                <ul className="mt-1 divide-y divide-[var(--surface-muted)]">
                  {core.map((a) => {
                    const r = checkin?.area_ratings?.[a.id];
                    return (
                      <li key={a.id} className="flex min-h-12 items-center gap-2">
                        <AreaIcon icon={a.icon} color={a.color} className="size-4" /><span className="flex-1 text-sm text-navy">{a.name}</span>
                        <div role="radiogroup" aria-label={`How ${a.name} went`} className="flex gap-1.5">
                          {([[1, "😞", "Rough"], [2, "😐", "Okay"], [3, "🙂", "Good"]] as const).map(([n, face, word]) => (
                            <button key={n} type="button" role="radio" aria-checked={r === n} aria-label={word} onClick={() => rate(a.id, n)}
                              className={`grid size-9 place-items-center rounded-lg border text-base ${r === n ? "border-primary bg-primary-soft" : "border-line"}`}>{face}</button>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
              {value && (
                <section aria-label="Today's value" className="rounded-2xl border border-[#F2D9A8] bg-gradient-to-br from-[#FFF6DB] to-[#FBEDE6] p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--idea)]">Today&apos;s value</p>
                  <p className="mt-1 text-xl font-bold text-navy">Did you live {value.name}?</p>
                  <div role="radiogroup" aria-label={`Did you live ${value.name}`} className="mt-2.5 grid grid-cols-3 gap-2">
                    {([["no", "Not really"], ["some", "Some"], ["yes", "Yes"]] as const).map(([k, word]) => (
                      <button key={k} type="button" role="radio" aria-checked={checkin?.value_lived === k}
                        onClick={() => void saveCheckin(t, { value_id: checkin?.value_id ?? value.id, value_lived: k })}
                        className={`h-10 rounded-lg border text-sm font-semibold ${checkin?.value_lived === k ? "border-primary bg-primary text-white" : "border-line bg-white text-navy"}`}>{word}</button>
                    ))}
                  </div>
                  <EditText value={checkin?.value_note ?? ""} label="Where did it show up?" placeholder="Where? (optional)"
                    onSave={(v) => void saveCheckin(t, { value_note: v.trim().slice(0, 300) || null })}
                    className="mt-2.5 w-full rounded-lg border border-[#E6C98A] bg-white/70 px-3 py-2 text-base outline-none focus:border-primary md:text-sm" />
                </section>
              )}
              <p className="text-xs text-muted">These show in the Weekly Review as a week of dots.</p>
            </>
          )}
        </div>

        <div className="px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-2">
          {step === 0 && <button type="button" className={primary} onClick={() => setStep(1)}>{undecided ? `Next (${undecided} left undecided)` : "Next: tomorrow's first focus"}</button>}
          {step === 1 && <button type="button" className={primary} onClick={() => setStep(2)}>{focus ? "Next: check in" : "Skip for now"}</button>}
          {step === 2 && <button type="button" className={primary} onClick={() => setStep(3)}>Close the day</button>}
        </div>
      </div>
    </div>
  );
}

