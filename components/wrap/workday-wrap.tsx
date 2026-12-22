"use client";

// Part 5 (E1): Workday wrap at 4 PM on weekdays, in three steps matching Figma 07, 07B, 07C:
// 1. What got done + Reschedule unfinished (Helm suggests a day; accept all in one tap or edit) + Day off button
// 2. Clear Teamwork (Move each waiting task to Teamwork or Remove from Teamwork)
// 3. Start tomorrow with focus (pick a suggested task or write your own focus)

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Calendar, Check, ChevronDown, Pencil, X } from "lucide-react";
import { HelmCompass } from "@/components/brand/helm-compass";
import { MoveSheet, removeFromTeamwork } from "@/components/today/plan-card";
import { artFor } from "@/lib/art";
import {
  addDayOff,
  completeItem,
  db,
  mutate,
  pickForDay,
  saveCheckin,
  useCompletedItems,
  useDayPicks,
  useDaysOff,
  useItems,
  useTeamworkMoves,
} from "@/lib/data";
import { today } from "@/lib/dates";
import { nextWorkday } from "@/lib/days-off";
import { fetchWrapSuggestions } from "@/lib/integrations";
import { deleteTask } from "@/lib/task-moves";
import { isListed } from "@/lib/tasks-view";
import type { Item } from "@/lib/types";
import { defaultRescheduleDate, formatFocusDay, rescheduleChoices } from "@/lib/wrap";

export function WorkdayWrap({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <WorkdayWrapBody onClose={onClose} />;
}

function WorkdayWrapBody({ onClose }: { onClose: () => void }) {
  const day = today();
  const art = artFor(day, "wrap");
  const { items } = useItems();
  const { items: doneToday } = useCompletedItems(day);
  const { moves: movedToday } = useTeamworkMoves(day);
  const { daysOff } = useDaysOff();
  const nextDay = useMemo(() => nextWorkday(day, daysOff), [day, daysOff]);
  const nextDayPicks = useDayPicks(nextDay);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [unfinished, setUnfinished] = useState<Item[]>([]);
  const [planDates, setPlanDates] = useState<Record<string, string>>({});
  const [checkedNow, setCheckedNow] = useState<Set<string>>(() => new Set());
  const [applying, setApplying] = useState(false);
  const [movingItem, setMovingItem] = useState<Item | null>(null);
  const [selectedFocusId, setSelectedFocusId] = useState<string | null>(null);
  const [writingCustom, setWritingCustom] = useState(false);
  const [customFocus, setCustomFocus] = useState("");
  const [movedToNext, setMovedToNext] = useState<Item[]>([]);
  const [savingFinish, setSavingFinish] = useState(false);

  const closeRef = useRef<HTMLButtonElement>(null);
  const seededList = useRef(false);

  useEffect(() => {
    closeRef.current?.focus();
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !movingItem) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, movingItem]);

  // Snapshot today's open non-Teamwork tasks once loaded so editing dates stays stable.
  const openPersonalToday = useMemo(
    () =>
      items
        .filter((i) => isListed(i) && !i.work && !i.parent_id && ((!!i.due_date && i.due_date <= day) || i.picked_for === day))
        .sort(
          (a, b) =>
            (a.picked_for === day ? a.pick_rank ?? 9 : 9) - (b.picked_for === day ? b.pick_rank ?? 9 : 9) ||
            (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
            a.created_at.localeCompare(b.created_at),
        ),
    [items, day],
  );

  useEffect(() => {
    if (seededList.current || openPersonalToday.length === 0) return;
    seededList.current = true;
    setUnfinished(openPersonalToday);
    const defaults: Record<string, string> = {};
    openPersonalToday.forEach((it, idx) => {
      defaults[it.id] = defaultRescheduleDate(idx, day, daysOff);
    });
    setPlanDates(defaults);

    void fetchWrapSuggestions(
      day,
      openPersonalToday.map((i) => i.id),
    )
      .then((res) => {
        if (!res.suggestions) return;
        setPlanDates((cur) => {
          const next = { ...cur };
          for (const [id, d] of Object.entries(res.suggestions)) {
            // Only apply Helm's suggestion if still on the initial default
            if (next[id] === defaults[id]) next[id] = d;
          }
          return next;
        });
      })
      .catch(() => {
        // Keep deterministic defaults silently.
      });
  }, [openPersonalToday, day, daysOff]);

  const waitingTeamwork = useMemo(
    () => items.filter((i) => isListed(i) && i.work && !i.parent_id).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [items],
  );

  const doneSummary = useMemo(() => {
    const out: { id: string; title: string; badge?: string }[] = [
      ...doneToday.map((i) => ({ id: i.id, title: i.title })),
      ...movedToday.map((m) => ({ id: `tw-${m.id}`, title: m.title, badge: "Teamwork" })),
    ];
    return out;
  }, [doneToday, movedToday]);

  const remainingUnfinished = useMemo(
    () => unfinished.filter((i) => !checkedNow.has(i.id)),
    [unfinished, checkedNow],
  );

  async function markDoneNow(item: Item) {
    setCheckedNow((prev) => new Set(prev).add(item.id));
    try {
      await completeItem(item.id);
    } catch {
      setCheckedNow((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  }

  async function acceptAllAndContinue() {
    setApplying(true);
    const pushedTomorrow: Item[] = [];
    try {
      for (const item of remainingUnfinished) {
        const choice = planDates[item.id] ?? nextDay;
        if (choice === "drop") {
          deleteTask(item);
        } else {
          const newDue = choice === "undated" ? null : choice;
          await mutate(
            db()
              .from("items")
              .update({ due_date: newDue, picked_for: null, pick_rank: null, block_id: null, due_time: null })
              .eq("id", item.id),
            "items",
          );
          if (newDue === nextDay) pushedTomorrow.push({ ...item, due_date: nextDay });
        }
      }
      setMovedToNext(pushedTomorrow);
      setStep(2);
    } finally {
      setApplying(false);
    }
  }

  async function markTodayOff() {
    await addDayOff(day, day, "Day off");
    onClose();
  }

  // Candidates for Step 3: tasks scheduled for the next working day (plus anything we just moved there).
  const focusCandidates = useMemo(() => {
    const map = new Map<string, { item: Item; suggested: boolean }>();
    for (const p of nextDayPicks.filter((x) => !x.done_at)) {
      map.set(p.id, { item: p, suggested: true });
    }
    for (const it of movedToNext) {
      if (!map.has(it.id)) map.set(it.id, { item: it, suggested: true });
    }
    for (const it of items) {
      if (isListed(it) && !it.work && !it.parent_id && it.due_date === nextDay && !map.has(it.id)) {
        map.set(it.id, { item: it, suggested: false });
      }
    }
    return [...map.values()].slice(0, 6);
  }, [nextDayPicks, movedToNext, items, nextDay]);

  useEffect(() => {
    if (step === 3 && !writingCustom && !selectedFocusId && focusCandidates.length > 0) {
      setSelectedFocusId(focusCandidates[0].item.id);
    }
  }, [step, writingCustom, selectedFocusId, focusCandidates]);

  async function finishWrap() {
    setSavingFinish(true);
    try {
      const picked = focusCandidates.find((c) => c.item.id === selectedFocusId)?.item ?? null;
      const focusLine = writingCustom ? customFocus.trim() : picked?.title ?? "";

      if (!writingCustom && picked) {
        const already = nextDayPicks.find((p) => p.id === picked.id);
        if (!already) {
          await pickForDay({ ...picked, due_date: nextDay }, nextDay, nextDayPicks);
        }
        const first = nextDayPicks.find((p) => p.pick_rank === 1 && p.id !== picked.id);
        if (first) {
          await mutate(db().from("items").update({ picked_for: null, pick_rank: null }).eq("id", first.id), "items");
          await mutate(db().from("items").update({ picked_for: nextDay, pick_rank: 1 }).eq("id", picked.id), "items");
        } else {
          await mutate(db().from("items").update({ picked_for: nextDay, pick_rank: 1 }).eq("id", picked.id), "items");
        }
      }

      if (focusLine) {
        await saveCheckin(nextDay, { daily_focus: focusLine.slice(0, 200) });
      }
      await saveCheckin(day, { wrapped_at: new Date().toISOString() });
      onClose();
    } finally {
      setSavingFinish(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-navy/75 backdrop-blur-sm md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Workday wrap"
        onClick={(e) => e.stopPropagation()}
        className="relative isolate flex h-dvh w-full max-w-[460px] flex-col overflow-hidden bg-[#0A223D] text-white shadow-2xl md:h-[min(840px,92dvh)] md:rounded-[30px]"
      >
        {/* Full-bleed atmospheric background */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/brand/today/${art.name}.jpg`}
          alt=""
          draggable={false}
          style={{ objectPosition: art.focus }}
          className="absolute inset-0 -z-20 size-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(12,44,82,0.86)_0%,rgba(11,36,68,0.82)_48%,rgba(7,22,40,0.96)_100%)]"
        />

        {/* Top progress segments + header */}
        <div className="shrink-0 px-5 pt-[max(14px,env(safe-area-inset-top))]">
          <div className="flex gap-1.5" role="group" aria-label="Workday wrap progress">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`Step ${n} of 3`}
                onClick={() => setStep(n as 1 | 2 | 3)}
                className="flex-1 py-1"
              >
                <span className={`block h-[3px] w-full rounded-full ${n <= step ? "bg-white" : "bg-white/30"}`} />
              </button>
            ))}
          </div>

          <div className="mt-3.5 flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-full bg-white/15 text-white">
              <HelmCompass className="size-[18px]" />
            </span>
            <p className="text-[15px] font-bold">
              Workday wrap <span className="font-normal text-white/70">· {step} of 3</span>
            </p>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close workday wrap"
              className="ml-auto grid size-10 place-items-center rounded-full bg-white/12 text-white hover:bg-white/20"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Step 1: Done + Reschedule unfinished */}
        {step === 1 && (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4 pt-6">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">Weekdays · 4 PM</p>
              <h2 className="mt-1.5 text-[40px] font-bold leading-[1.04] tracking-[-0.03em]">That&apos;s a wrap.</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-white/80">
                Review what got done and choose when unfinished work should return.
              </p>

              {/* Here's what you did */}
              <section aria-label="Here's what you did" className="mt-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[16px] font-bold text-white">Here&apos;s what you did</h3>
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#9CCFFF]">
                    {doneSummary.length} done
                  </span>
                </div>
                {doneSummary.length === 0 ? (
                  <p className="mt-2.5 text-sm text-white/65">Nothing checked off yet today.</p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {doneSummary.slice(0, 6).map((d) => (
                      <li key={d.id} className="flex items-center gap-3 text-[15px] text-white/95">
                        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-white/15 text-[#9CCFFF]">
                          <Check className="size-3 stroke-[2.5]" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1 truncate">{d.title}</span>
                        {d.badge && (
                          <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-[#9CCFFF]">
                            {d.badge}
                          </span>
                        )}
                      </li>
                    ))}
                    {doneSummary.length > 6 && (
                      <li className="text-xs text-white/65">+ {doneSummary.length - 6} more finished</li>
                    )}
                  </ul>
                )}
              </section>

              {/* Reschedule unfinished */}
              <section aria-label="Reschedule unfinished" className="mt-7">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[16px] font-bold text-white">Reschedule unfinished</h3>
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#9CCFFF]">
                    {remainingUnfinished.length} open
                  </span>
                </div>
                {remainingUnfinished.length === 0 ? (
                  <p className="mt-2.5 text-sm text-white/70">Nothing left open today. Clean slate.</p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {remainingUnfinished.map((item, idx) => {
                      const chosen = planDates[item.id] ?? defaultRescheduleDate(idx, day, daysOff);
                      const choices = rescheduleChoices(day, daysOff, chosen);
                      return (
                        <li key={item.id} className="flex items-center gap-2.5">
                          <button
                            type="button"
                            aria-label={`Mark ${item.title} done`}
                            onClick={() => void markDoneNow(item)}
                            className="grid size-6 shrink-0 place-items-center rounded-full border-[1.5px] border-white/55 hover:border-white"
                          />
                          <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-white">
                            {item.title}
                          </span>
                          <div className="relative shrink-0">
                            <select
                              aria-label={`Reschedule ${item.title}`}
                              value={chosen}
                              onChange={(e) => setPlanDates((cur) => ({ ...cur, [item.id]: e.target.value }))}
                              className="h-8 appearance-none rounded-full border border-white/15 bg-[#123359] pl-3 pr-7 text-xs font-semibold text-white outline-none focus:border-white/60"
                            >
                              {choices.map((c) => (
                                <option key={c.value} value={c.value} className="bg-[#0D2746] text-white">
                                  {c.label}
                                </option>
                              ))}
                            </select>
                            <ChevronDown
                              className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-white/75"
                              aria-hidden="true"
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>

            <div className="shrink-0 space-y-3 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[13px] text-white/75">Not working today?</span>
                <button
                  type="button"
                  onClick={() => void markTodayOff()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <Calendar className="size-3.5" aria-hidden="true" />
                  Day off
                </button>
              </div>
              <button
                type="button"
                disabled={applying}
                onClick={() => void acceptAllAndContinue()}
                className="flex h-14 w-full items-center justify-between rounded-full bg-white px-6 text-[15px] font-semibold text-navy shadow-lg transition-colors hover:bg-[#F0F5FB] disabled:opacity-60"
              >
                <span>{applying ? "Applying..." : remainingUnfinished.length > 0 ? "Accept all" : "Continue"}</span>
                <ArrowRight className="size-5" aria-hidden="true" />
              </button>
            </div>
          </>
        )}

        {/* Step 2: Clear Teamwork */}
        {step === 2 && (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4 pt-6">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">Weekdays · 4 PM</p>
              <h2 className="mt-1.5 text-[40px] font-bold leading-[1.04] tracking-[-0.03em]">
                Clear
                <br />
                Teamwork.
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-white/80">
                Clear the tasks still waiting for Teamwork. Move each one or take it out of the group.
              </p>

              <section
                aria-label="Waiting for Teamwork"
                className="mt-6 rounded-[22px] border border-white/12 bg-[#081A30]/75 p-4 backdrop-blur-sm"
              >
                <div className="flex items-center justify-between gap-2 px-1">
                  <h3 className="text-[16px] font-bold text-white">Waiting for Teamwork</h3>
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#9CCFFF]">
                    {waitingTeamwork.length} waiting
                  </span>
                </div>

                {waitingTeamwork.length === 0 ? (
                  <p className="mt-3 px-1 text-sm text-white/75">All clear — nothing waiting for Teamwork.</p>
                ) : (
                  <ul className="mt-3.5 space-y-3">
                    {waitingTeamwork.map((item) => (
                      <li key={item.id} className="rounded-[16px] border border-white/10 bg-white/[0.08] p-3.5">
                        <p className="text-[15px] font-semibold text-white">{item.title}</p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            aria-label={`Move ${item.title} to Teamwork`}
                            onClick={() => setMovingItem(item)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover"
                          >
                            <ArrowRight className="size-3.5" aria-hidden="true" />
                            Move
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${item.title} from Teamwork`}
                            onClick={() => void removeFromTeamwork(item, day)}
                            className="inline-flex h-8 items-center rounded-full bg-white/10 px-3.5 text-xs font-semibold text-white/90 hover:bg-white/20"
                          >
                            Remove from Teamwork
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <div className="shrink-0 space-y-3 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 px-1 text-[13px] font-medium text-white/80 hover:text-white"
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                Back to unfinished tasks
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="flex h-14 w-full items-center justify-between rounded-full bg-white px-6 text-[15px] font-semibold text-navy shadow-lg transition-colors hover:bg-[#F0F5FB]"
              >
                <span>Continue</span>
                <ArrowRight className="size-5" aria-hidden="true" />
              </button>
            </div>
          </>
        )}

        {/* Step 3: Tomorrow's focus */}
        {step === 3 && (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4 pt-6">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">Weekdays · 4 PM</p>
              <h2 className="mt-1.5 text-[40px] font-bold leading-[1.04] tracking-[-0.03em]">
                Start tomorrow
                <br />
                with focus.
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-white/80">
                Choose the one task you want to start with. You can change it tomorrow.
              </p>

              <section
                aria-label="Tomorrow's focus"
                className="mt-6 rounded-[22px] border border-white/12 bg-[#081A30]/75 p-4 backdrop-blur-sm"
              >
                <p className="flex items-center gap-2 px-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#9CCFFF]">
                  <Calendar className="size-3.5" aria-hidden="true" />
                  {formatFocusDay(nextDay)}
                </p>

                {focusCandidates.length > 0 && (
                  <ul role="radiogroup" aria-label="First focus" className="mt-3 space-y-2.5">
                    {focusCandidates.map(({ item, suggested }, idx) => {
                      const on = !writingCustom && selectedFocusId === item.id;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => {
                              setWritingCustom(false);
                              setSelectedFocusId(item.id);
                            }}
                            className={`flex w-full items-center gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-colors ${
                              on
                                ? "border-primary/70 bg-white/[0.14]"
                                : "border-white/10 bg-white/[0.06] hover:bg-white/[0.1]"
                            }`}
                          >
                            <span
                              className={`grid size-6 shrink-0 place-items-center rounded-full border ${
                                on ? "border-primary bg-primary text-white" : "border-white/45"
                              }`}
                            >
                              {on && <Check className="size-3.5 stroke-[2.5]" aria-hidden="true" />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15px] font-semibold text-white">{item.title}</span>
                              <span className="block text-xs text-white/65">
                                {idx === 0 && suggested ? "Suggested first focus" : "From your plan"}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="mt-3">
                  {writingCustom ? (
                    <div className="rounded-[16px] border border-white/25 bg-white/10 p-3">
                      <label className="block text-xs font-semibold text-[#9CCFFF]">
                        Tomorrow&apos;s focus
                        <input
                          type="text"
                          value={customFocus}
                          onChange={(e) => setCustomFocus(e.target.value)}
                          placeholder="What matters most tomorrow?"
                          autoFocus
                          className="mt-1.5 w-full rounded-xl border border-white/20 bg-[#0A203A] px-3 py-2 text-base font-medium text-white outline-none placeholder:text-white/45 focus:border-white/60"
                        />
                      </label>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setWritingCustom(true)}
                      className="inline-flex items-center gap-2 px-1 py-2 text-[14px] font-semibold text-white/85 hover:text-white"
                    >
                      <Pencil className="size-3.5 text-[#9CCFFF]" aria-hidden="true" />
                      Write my own focus
                    </button>
                  )}
                </div>
              </section>
            </div>

            <div className="shrink-0 space-y-3 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 px-1 text-[13px] font-medium text-white/80 hover:text-white"
              >
                <ArrowLeft className="size-3.5" aria-hidden="true" />
                Back to Teamwork
              </button>
              <button
                type="button"
                disabled={savingFinish}
                onClick={() => void finishWrap()}
                className="flex h-14 w-full items-center justify-between rounded-full bg-white px-6 text-[15px] font-semibold text-navy shadow-lg transition-colors hover:bg-[#F0F5FB] disabled:opacity-60"
              >
                <span>{savingFinish ? "Saving..." : "Set focus & finish"}</span>
                <Check className="size-5" aria-hidden="true" />
              </button>
            </div>
          </>
        )}

        <MoveSheet item={movingItem} onClose={() => setMovingItem(null)} />
      </div>
    </div>
  );
}
