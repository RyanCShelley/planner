"use client";

// Part 5 (E2 & E3): Daily review in the evening (every day, including weekends and days off),
// matching Figma 08 · Daily review:
// - Day total hero: tasks finished + Teamwork moves + disciplines (events don't count)
// - Core 4 ratings out of 5
// - Value check (Lived it / Try again) + Win to celebrate (persists + logs to wins)
// - Personal Development 3 questions (saves directly to today's growth notebook entry)
// - Here's what's on tomorrow
// - Tonight (Helm writes from evening calendar, editable by Ryan)

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Moon, Pencil, Play, RefreshCw, Star, X } from "lucide-react";
import { PromptSettings } from "@/components/prompt-settings";
import { artFor } from "@/lib/art";
import { recordWin } from "@/lib/celebrations";
import {
  changed,
  db,
  mutate,
  saveCheckin,
  seedNotebooks,
  seedValues,
  useAreas,
  useCheckins,
  useCompletedItems,
  useDaysOff,
  useItems,
  useLifeValues,
  useNotebooks,
  useNotes,
  useTeamworkMoves,
} from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { useDisciplineChecks, useDisciplines } from "@/lib/disciplines";
import { valueOfDay } from "@/lib/deck";
import { nextWorkday } from "@/lib/days-off";
import { fetchTonightNote } from "@/lib/integrations";
import { isListed } from "@/lib/tasks-view";
import { dayTotalCount } from "@/lib/wrap";

export const GROWTH_PROMPTS = [
  { q: "What did I read, hear or practice?", label: "What did I read, hear, or practice?", placeholder: "Book, conversation, or practice..." },
  { q: "Key idea", label: "Key idea", placeholder: "The takeaway I want to remember..." },
  { q: "How I'll use it", label: "How I'll use it", placeholder: "One way I'll put it into practice..." },
] as const;

const titleDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function DailyReview({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <DailyReviewBody onClose={onClose} />;
}

function DailyReviewBody({ onClose }: { onClose: () => void }) {
  const day = today();
  const art = artFor(day, "review");
  const tomorrow = addDays(day, 1);

  const { areas } = useAreas();
  const { items } = useItems();
  const { items: doneToday } = useCompletedItems(day);
  const { moves: teamworkMoves } = useTeamworkMoves(day);
  const { disciplines } = useDisciplines();
  const disciplineChecks = useDisciplineChecks();
  const { checkins } = useCheckins(addDays(day, -2));
  const { values, loading: valuesLoading } = useLifeValues();
  const { notebooks, loading: booksLoading } = useNotebooks();
  const { notes } = useNotes();
  const { daysOff } = useDaysOff();

  const checkin = useMemo(() => checkins.find((c) => c.day === day) ?? null, [checkins, day]);
  const tomorrowCheckin = useMemo(() => checkins.find((c) => c.day === tomorrow) ?? null, [checkins, tomorrow]);
  const coreAreas = useMemo(() => areas.filter((a) => a.name !== "General").slice(0, 4), [areas]);
  const value = useMemo(() => valueOfDay(values, day, checkin?.value_id), [values, day, checkin?.value_id]);

  // Seed default values & notebooks if missing
  const seededV = useRef(false);
  const seededB = useRef(false);
  useEffect(() => {
    if (!valuesLoading && values.length === 0 && !seededV.current) {
      seededV.current = true;
      void seedValues();
    }
  }, [valuesLoading, values.length]);
  useEffect(() => {
    if (!booksLoading && notebooks.length === 0 && !seededB.current) {
      seededB.current = true;
      void seedNotebooks();
    }
  }, [booksLoading, notebooks.length]);

  // E3: Day's total = tasks finished + Teamwork moves + disciplines kept today (events don't count).
  const disciplinesKept = useMemo(() => {
    let count = 0;
    for (const d of disciplines) {
      if (disciplineChecks.get(d.id)?.get(day) === "done") count++;
    }
    return count;
  }, [disciplines, disciplineChecks, day]);

  const totals = useMemo(
    () =>
      dayTotalCount({
        tasksFinished: doneToday.length,
        teamworkMoves: teamworkMoves.length,
        disciplinesKept,
      }),
    [doneToday.length, teamworkMoves.length, disciplinesKept],
  );

  // Local state hydrated from check-in & Personal Development notebook
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [valueLived, setValueLived] = useState<"yes" | "no" | "some" | null>(null);
  const [winText, setWinText] = useState("");
  const [editingWin, setEditingWin] = useState(false);
  const [growthAnswers, setGrowthAnswers] = useState<string[]>(["", "", ""]);
  const [growthLoaded, setGrowthLoaded] = useState(false);
  const [growthEdited, setGrowthEdited] = useState(false);
  const [tonightNote, setTonightNote] = useState("");
  const [editingTonight, setEditingTonight] = useState(false);
  const [tonightLoading, setTonightLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const hydrated = useRef(false);
  const fetchedTonight = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!checkin || hydrated.current) return;
    hydrated.current = true;
    const initialRatings: Record<string, number> = {};
    for (const [aid, val] of Object.entries(checkin.area_ratings ?? {})) {
      initialRatings[aid] = checkin.rating_scale === 5 || val > 3 ? val : val === 1 ? 2 : val === 2 ? 3 : 5;
    }
    setRatings(initialRatings);
    setValueLived(checkin.value_lived ?? null);
    setWinText(checkin.win_text ?? "");
    if (checkin.tonight_note) setTonightNote(checkin.tonight_note);
  }, [checkin]);

  // Fetch Helm's Tonight line once when opening if not yet set
  useEffect(() => {
    if (fetchedTonight.current) return;
    if (checkin?.tonight_note) {
      fetchedTonight.current = true;
      setTonightNote(checkin.tonight_note);
      return;
    }
    fetchedTonight.current = true;
    setTonightLoading(true);
    void fetchTonightNote(day, false)
      .then((res) => {
        if (res.tonight_note) setTonightNote(res.tonight_note);
      })
      .catch(() => {
        setTonightNote("No events on the calendar tonight. Be present with family at dinner.");
      })
      .finally(() => setTonightLoading(false));
  }, [day, checkin?.tonight_note]);

  const growthBook = useMemo(() => notebooks.find((b) => b.key === "growth") ?? null, [notebooks]);
  const todaysGrowth = useMemo(
    () => (growthBook ? notes.find((n) => n.notebook_id === growthBook.id && n.entry_date === day) ?? null : null),
    [growthBook, notes, day],
  );
  useEffect(() => {
    if (growthLoaded || !todaysGrowth) return;
    const fields = todaysGrowth.fields ?? [];
    setGrowthAnswers(GROWTH_PROMPTS.map((p, idx) => fields.find((f) => f.q === p.q)?.a ?? fields[idx]?.a ?? ""));
    setGrowthLoaded(true);
  }, [growthLoaded, todaysGrowth]);

  const suggestedWin = useMemo(() => {
    if (winText.trim()) return winText;
    if (doneToday[0]?.title) return doneToday[0].title;
    if (teamworkMoves[0]?.title) return teamworkMoves[0].title;
    return "";
  }, [winText, doneToday, teamworkMoves]);

  // Tomorrow's preview list (tomorrow's scheduled tasks + next workday if tomorrow is off)
  const previewDay = tomorrow;
  const tomorrowItems = useMemo(() => {
    const target = items.filter((i) => isListed(i) && !i.parent_id && (i.due_date === previewDay || i.picked_for === previewDay));
    if (target.length > 0) return target.slice(0, 4);
    const nextW = nextWorkday(day, daysOff);
    return items.filter((i) => isListed(i) && !i.parent_id && (i.due_date === nextW || i.picked_for === nextW)).slice(0, 4);
  }, [items, previewDay, day, daysOff]);

  function setAreaRating(areaId: string, val: number) {
    const next = { ...ratings, [areaId]: val };
    setRatings(next);
    void saveCheckin(day, { area_ratings: next, rating_scale: 5 });
  }

  function pickValueLived(choice: "yes" | "no") {
    setValueLived(choice);
    void saveCheckin(day, { value_id: checkin?.value_id ?? value?.id ?? null, value_lived: choice });
  }

  async function refreshTonight() {
    setTonightLoading(true);
    try {
      const res = await fetchTonightNote(day, true);
      setTonightNote(res.tonight_note);
      await saveCheckin(day, { tonight_note: res.tonight_note });
    } finally {
      setTonightLoading(false);
    }
  }

  async function finishReview() {
    setSaving(true);
    try {
      const finalWin = (winText.trim() || suggestedWin.trim()).slice(0, 300);
      const finalTonight = tonightNote.trim().slice(0, 400);

      // Save the Personal Development entry only if he changed an answer here: this morning's conversation may have
      // written it, under his own prompts.
      if (growthEdited) {
        let book = growthBook;
        if (!book) {
          await seedNotebooks();
          const { data } = await db().from("notebooks").select("*").eq("key", "growth").limit(1);
          book = (data?.[0] as typeof growthBook) ?? null;
        }
        if (book) {
          const fields = GROWTH_PROMPTS.map((p, idx) => ({ q: p.q, a: growthAnswers[idx] ?? "" }));
          if (todaysGrowth) {
            await mutate(
              db().from("notes").update({ fields, updated_at: new Date().toISOString() }).eq("id", todaysGrowth.id),
              "notes",
            );
          } else {
            const { error } = await db().from("notes").insert({
              notebook_id: book.id,
              entry_date: day,
              title: `${book.name} · ${titleDate(day)}`,
              body: "",
              fields,
            });
            if (!error) changed("notes");
          }
        }
      }

      if (finalWin) {
        void recordWin({ kind: "daily", ref_key: day, title: finalWin });
      }

      await saveCheckin(day, {
        area_ratings: Object.keys(ratings).length ? ratings : checkin?.area_ratings ?? {},
        rating_scale: Object.keys(ratings).length ? 5 : checkin?.rating_scale ?? 5,
        value_id: checkin?.value_id ?? value?.id ?? null,
        value_lived: valueLived ?? checkin?.value_lived ?? null,
        win_text: finalWin || null,
        tonight_note: finalTonight || null,
        closed_at: new Date().toISOString(),
      });

      onClose();
    } finally {
      setSaving(false);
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
        aria-label="Daily review"
        onClick={(e) => e.stopPropagation()}
        className="relative flex h-dvh w-full max-w-[480px] flex-col overflow-hidden bg-bg text-navy shadow-2xl md:h-[min(860px,92dvh)] md:rounded-[30px]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-[max(16px,env(safe-area-inset-top))]">
          <div>
            <h2 className="text-[24px] font-bold leading-tight tracking-[-0.02em] text-navy">Daily review</h2>
            <p className="text-[13px] text-muted">Evening check-in</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close daily review"
            className="grid size-10 place-items-center rounded-full border border-line bg-white text-muted hover:text-navy"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-5 pt-2">
          {/* Today in review hero (E3) */}
          <section
            aria-label="Today in review"
            className="relative isolate overflow-hidden rounded-[22px] bg-[#0F3F7C] px-5 py-5 text-white"
          >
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
              className="absolute inset-0 -z-10 bg-[linear-gradient(95deg,rgba(14,56,112,0.92)_0%,rgba(16,66,130,0.78)_55%,rgba(10,30,58,0.52)_100%)]"
            />
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#9CCFFF]">
              <Play className="size-3 fill-current" aria-hidden="true" />
              Today in review
            </p>
            <p className="mt-1 text-[34px] font-bold leading-[1.05] tracking-[-0.025em]">
              {totals.total} done today
            </p>
            <p className="mt-1.5 text-[13px] text-white/85">{totals.summaryLine}</p>
          </section>

          {/* Core 4 ratings out of 5 */}
          <section aria-label="Core 4 ratings">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[17px] font-bold text-navy">Core 4</h3>
              <span className="text-xs text-muted">Rate each area out of 5</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {coreAreas.map((area) => {
                const current = ratings[area.id] ?? 0;
                return (
                  <div
                    key={area.id}
                    className="flex flex-col justify-between rounded-[16px] border border-line bg-white px-3 py-2.5"
                  >
                    <span className="text-[12px] font-semibold leading-tight text-navy">{area.name}</span>
                    <div className="relative mt-2">
                      <select
                        aria-label={`Rate ${area.name} out of 5`}
                        value={current ? String(current) : ""}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (n >= 1 && n <= 5) setAreaRating(area.id, n);
                        }}
                        className="w-full appearance-none rounded bg-transparent pr-5 text-[16px] font-bold text-primary outline-none focus-visible:ring-1 focus-visible:ring-primary"
                      >
                        <option value="">–/5</option>
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={String(n)}>
                            {n}/5
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute right-0 top-1/2 size-3.5 -translate-y-1/2 text-muted"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Value check & Win to celebrate */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <section aria-label="Value check" className="rounded-[18px] border border-line bg-white p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted">Value check</p>
              <p className="mt-1 text-[15px] font-bold text-navy">{value?.name ?? "Today's value"}</p>
              <div role="radiogroup" aria-label={`Did you live ${value?.name ?? "your value"}`} className="mt-2.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  role="radio"
                  aria-checked={valueLived === "yes"}
                  onClick={() => pickValueLived("yes")}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    valueLived === "yes" ? "bg-primary text-white" : "bg-primary-soft text-primary hover:bg-[#D8EAFC]"
                  }`}
                >
                  Lived it
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={valueLived === "no"}
                  onClick={() => pickValueLived("no")}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    valueLived === "no" ? "bg-navy text-white" : "bg-bg text-muted hover:text-navy"
                  }`}
                >
                  Try again
                </button>
              </div>
            </section>

            <section aria-label="Win to celebrate" className="rounded-[18px] border border-line bg-white p-3.5">
              <div className="flex items-center justify-between gap-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted">Win to celebrate</p>
                <button
                  type="button"
                  aria-label="Edit win to celebrate"
                  onClick={() => setEditingWin((v) => !v)}
                  className="grid size-7 place-items-center rounded-full text-primary hover:bg-primary-soft"
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                </button>
              </div>
              {editingWin || !suggestedWin ? (
                <input
                  type="text"
                  aria-label="Win to celebrate"
                  value={winText}
                  placeholder={suggestedWin || "What went well today?"}
                  onChange={(e) => setWinText(e.target.value)}
                  onBlur={() => setEditingWin(false)}
                  className="mt-1.5 w-full rounded-xl border border-line bg-bg px-2.5 py-1.5 text-base text-navy outline-none focus:border-primary md:text-sm"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!winText) setWinText(suggestedWin);
                    setEditingWin(true);
                  }}
                  className="mt-1 block w-full text-left"
                >
                  <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-navy">{suggestedWin}</p>
                  <Star className="mt-1.5 size-3.5 text-primary" aria-hidden="true" />
                </button>
              )}
            </section>
          </div>

          {/* Personal Development (3 evening questions, D2 & E2) */}
          <section aria-label="Personal Development" className="space-y-3 pt-1">
            <h3 className="text-[18px] font-bold text-navy">Personal Development</h3>
            {GROWTH_PROMPTS.map((p, idx) => (
              <label key={p.q} className="block">
                <span className="block text-[13px] font-bold text-navy">{p.label}</span>
                <input
                  type="text"
                  aria-label={p.label}
                  value={growthAnswers[idx] ?? ""}
                  placeholder={p.placeholder}
                  onChange={(e) => {
                    const val = e.target.value;
                    setGrowthEdited(true);
                    setGrowthAnswers((prev) => prev.map((x, i) => (i === idx ? val : x)));
                  }}
                  className="mt-1.5 h-11 w-full rounded-[14px] border border-line bg-white px-3.5 text-base text-navy outline-none placeholder:text-muted/75 focus:border-primary md:text-sm"
                />
              </label>
            ))}
          </section>

          {/* Here's what's on tomorrow */}
          <section aria-label="Here's what's on tomorrow" className="rounded-[18px] border border-line bg-white p-4">
            <h3 className="text-[15px] font-bold text-navy">Here&apos;s what&apos;s on tomorrow</h3>
            {tomorrowCheckin?.daily_focus && (
              <p className="mt-1.5 text-xs font-semibold text-primary">
                Focus: {tomorrowCheckin.daily_focus}
              </p>
            )}
            {tomorrowItems.length === 0 ? (
              <p className="mt-1.5 text-sm text-muted">Nothing dated for tomorrow yet.</p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {tomorrowItems.map((it) => (
                  <li key={it.id} className="flex items-center gap-2.5 text-[14px] text-navy">
                    <span className="size-4 shrink-0 rounded-full border border-[#9FB2C7]" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{it.title}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Tonight (Helm summary from evening calendar, editable) */}
          <section aria-label="Tonight" className="rounded-[18px] bg-primary-soft p-3.5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-white text-primary">
                <Moon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-primary">Tonight</p>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={tonightLoading}
                      aria-label="Refresh tonight summary"
                      onClick={() => void refreshTonight()}
                      className="grid size-7 place-items-center rounded-full text-primary hover:bg-white/70 disabled:opacity-50"
                    >
                      <RefreshCw className={`size-3.5 ${tonightLoading ? "animate-spin" : ""}`} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Edit tonight summary"
                      onClick={() => setEditingTonight((v) => !v)}
                      className="grid size-7 place-items-center rounded-full text-primary hover:bg-white/70"
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {editingTonight ? (
                  <input
                    type="text"
                    aria-label="Tonight note"
                    value={tonightNote}
                    onChange={(e) => setTonightNote(e.target.value)}
                    onBlur={() => {
                      setEditingTonight(false);
                      void saveCheckin(day, { tonight_note: tonightNote.trim().slice(0, 400) || null });
                    }}
                    autoFocus
                    className="mt-1 w-full rounded-xl border border-primary/30 bg-white px-2.5 py-1.5 text-base text-navy outline-none focus:border-primary md:text-sm"
                  />
                ) : (
                  <p className="mt-0.5 text-[14px] font-medium leading-snug text-navy">
                    {tonightLoading && !tonightNote
                      ? "Checking your evening calendar..."
                      : tonightNote || "Be present with family at dinner."}
                  </p>
                )}
              </div>
            </div>
          </section>

          <details className="rounded-[18px] border border-line bg-white px-4 py-2 text-sm">
            <summary className="cursor-pointer py-1 text-xs font-semibold text-muted">Notification times</summary>
            <PromptSettings />
          </details>
        </div>

        {/* Sticky primary blue pill CTA */}
        <div className="shrink-0 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void finishReview()}
            className="flex h-14 w-full items-center justify-between rounded-full bg-primary px-6 text-[15px] font-semibold text-white shadow-md transition-colors hover:bg-primary-hover disabled:opacity-60"
          >
            <span>{saving ? "Saving..." : "Finish review"}</span>
            <Check className="size-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
