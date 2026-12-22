"use client";

// Part 4: Morning ritual (D1-D3, D6). Five steps in order:
// 01 Life plan (purpose, value, 3 resolutions) -> 02 Financial vision -> 03 Core 4 review ->
// 04 Devotional ("How does this apply to me?") -> 05 Personal development (check-off) ->
// Morning preview (Helm's daily brief + Up next up to 4 tasks with Swap).

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Heart, Play, RefreshCw, X } from "lucide-react";
import { HelmCompass } from "@/components/brand/helm-compass";
import { UpNextList, fallbackUpNextIds } from "@/components/morning/up-next-list";
import { artFor } from "@/lib/art";
import {
  changed,
  db,
  mutate,
  saveCheckin,
  seedNotebooks,
  seedValues,
  useAreas,
  useCheckins,
  useCurrentFocuses,
  useDeckCards,
  useItems,
  useLifePlanDocs,
  useLifeValues,
  useNotebooks,
  useNotes,
  useProjects,
} from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { buildLifePlanCards, financialCardsFor, valueOfDay, type CoreLine, type LifePlanCardItem } from "@/lib/deck";
import { fetchMorningBrief } from "@/lib/integrations";
import { stripHtml } from "@/lib/text";
import type { StartStep } from "@/lib/types";

type MorningStage = "start" | "life_plan" | "financial" | "core4" | "devotional" | "personal_dev" | "preview";

const STEPS: { stage: Exclude<MorningStage, "start" | "preview">; num: string; label: string; stepKey: StartStep }[] = [
  { stage: "life_plan", num: "01", label: "Life plan", stepKey: "life_plan" },
  { stage: "financial", num: "02", label: "Financial vision", stepKey: "financial" },
  { stage: "core4", num: "03", label: "Core 4 review", stepKey: "core4" },
  { stage: "devotional", num: "04", label: "Devotional", stepKey: "devotional" },
  { stage: "personal_dev", num: "05", label: "Personal development", stepKey: "personal_dev" },
];

export const DEVOTIONAL_PROMPTS = [
  { q: "What did I just read?", placeholder: "Passage, title, or a few lines..." },
  { q: "What stuck out?", placeholder: "A line or idea that stayed with me..." },
  { q: "How does this apply to me?", placeholder: "What this means for my life right now..." },
  { q: "Prayer", placeholder: "Write a prayer..." },
] as const;

const LEGACY_PROMPT_3 = "What do I need to change?";

const titleDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function stageIndex(stage: MorningStage): number {
  const idx = STEPS.findIndex((s) => s.stage === stage);
  return idx === -1 ? (stage === "preview" ? STEPS.length : 0) : idx + 1;
}

export function MorningRitual({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <MorningRitualBody onClose={onClose} />;
}

function MorningRitualBody({ onClose }: { onClose: () => void }) {
  const day = today();
  const art = artFor(day, "morning");
  const devArt = artFor(day, "devotional");

  const { cards, loading: cardsLoading } = useDeckCards();
  const { values, loading: valuesLoading } = useLifeValues();
  const { checkins } = useCheckins(addDays(day, -30));
  const { areas } = useAreas();
  const { focuses } = useCurrentFocuses();
  const { projects } = useProjects();
  const { docs } = useLifePlanDocs();
  const { notebooks, loading: booksLoading } = useNotebooks();
  const { notes } = useNotes();
  const { items } = useItems();

  const checkin = useMemo(() => checkins.find((c) => c.day === day) ?? null, [checkins, day]);

  // Seed default values & built-in notebooks once if missing.
  const seededValues = useRef(false);
  const seededBooks = useRef(false);
  useEffect(() => {
    if (!valuesLoading && values.length === 0 && !seededValues.current) {
      seededValues.current = true;
      void seedValues();
    }
  }, [valuesLoading, values.length]);
  useEffect(() => {
    if (!booksLoading && notebooks.length === 0 && !seededBooks.current) {
      seededBooks.current = true;
      void seedNotebooks();
    }
  }, [booksLoading, notebooks.length]);

  const [stage, setStage] = useState<MorningStage>("start");
  const [cardIdx, setCardIdx] = useState(0);
  const [personalDevDone, setPersonalDevDone] = useState<boolean>(false);
  const [devotionalAnswers, setDevotionalAnswers] = useState<string[]>(["", "", "", ""]);
  const [devotionalLoaded, setDevotionalLoaded] = useState(false);
  const [devotionalSaving, setDevotionalSaving] = useState(false);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefText, setBriefText] = useState<string>("");
  const [upNextIds, setUpNextIds] = useState<string[]>([]);
  const swipeStartX = useRef<number | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, [stage]);

  // Hydrate check-in state when loaded.
  const hydratedCheckin = useRef(false);
  useEffect(() => {
    if (!checkin || hydratedCheckin.current) return;
    hydratedCheckin.current = true;
    setPersonalDevDone(Boolean(checkin.personal_dev_done));
    if (checkin.daily_brief) setBriefText(checkin.daily_brief);
    if (checkin.up_next_ids?.length) setUpNextIds(checkin.up_next_ids);
  }, [checkin]);

  // Hydrate today's existing Devotional notebook answers if already written today.
  const devotionalBook = useMemo(() => notebooks.find((b) => b.key === "devotional") ?? null, [notebooks]);
  const todaysDevotional = useMemo(
    () => (devotionalBook ? notes.find((n) => n.notebook_id === devotionalBook.id && n.entry_date === day) ?? null : null),
    [devotionalBook, notes, day],
  );
  useEffect(() => {
    if (devotionalLoaded || !todaysDevotional) return;
    const fields = todaysDevotional.fields ?? [];
    const lookup = (prompt: string, fallbackIndex: number) => {
      const exact = fields.find((f) => f.q === prompt)?.a;
      if (exact !== undefined) return exact;
      if (fallbackIndex === 2) {
        const legacy = fields.find((f) => f.q === LEGACY_PROMPT_3)?.a;
        if (legacy !== undefined) return legacy;
      }
      return fields[fallbackIndex]?.a ?? "";
    };
    setDevotionalAnswers(DEVOTIONAL_PROMPTS.map((p, i) => lookup(p.q, i)));
    setDevotionalLoaded(true);
  }, [devotionalLoaded, todaysDevotional]);

  const lifePlanCards: LifePlanCardItem[] = useMemo(
    () => buildLifePlanCards({ cards, values, chosenValueId: checkin?.value_id, day }),
    [cards, values, checkin?.value_id, day],
  );
  const safeCardIdx = lifePlanCards.length ? Math.min(cardIdx, lifePlanCards.length - 1) : 0;
  const activeLifeCard = lifePlanCards[safeCardIdx] ?? null;

  const financialCards = useMemo(() => financialCardsFor(cards), [cards]);
  const financialDoc = useMemo(
    () => docs.find((d) => d.slug === "think_and_grow_rich" || d.title.toLowerCase().includes("financial")) ?? null,
    [docs],
  );

  const coreAreas: CoreLine[] = useMemo(
    () =>
      areas
        .filter((a) => a.name !== "General")
        .slice(0, 4)
        .map((a) => {
          const focus = stripHtml(focuses.find((f) => f.area_id === a.id)?.body ?? "")
            .split("\n")
            .map((l) => l.trim())
            .find(Boolean);
          const project = projects.find((p) => p.area_id === a.id && p.status === "active");
          return {
            id: a.id,
            name: a.name,
            icon: a.icon,
            line: (focus ?? project?.title ?? "Decide one clear move in this area today.").slice(0, 120),
          };
        }),
    [areas, focuses, projects],
  );

  // Keyboard navigation (Escape closes; arrows flip Life plan cards).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (stage === "life_plan" && lifePlanCards.length > 1) {
        if (e.key === "ArrowRight") setCardIdx((i) => Math.min(i + 1, lifePlanCards.length - 1));
        if (e.key === "ArrowLeft") setCardIdx((i) => Math.max(i - 1, 0));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, stage, lifePlanCards.length]);

  const currentDoneSteps = useMemo(() => new Set<StartStep>(checkin?.start_done ?? []), [checkin?.start_done]);

  async function markStepDone(step: StartStep, extra: Record<string, unknown> = {}) {
    const next = Array.from(new Set([...(checkin?.start_done ?? []), step])) as StartStep[];
    await saveCheckin(day, { start_done: next, ...extra });
  }

  async function completeLifePlanStep() {
    const chosenValue = valueOfDay(values, day, checkin?.value_id);
    const shownResIds = lifePlanCards.flatMap((c) =>
      c.kind === "resolution" && c.card.last_shown !== day ? [c.card.id] : [],
    );
    await markStepDone("life_plan", {
      deck_read_at: checkin?.deck_read_at ?? new Date().toISOString(),
      value_id: checkin?.value_id ?? chosenValue?.id ?? null,
    });
    if (shownResIds.length) {
      void mutate(db().from("deck_cards").update({ last_shown: day }).in("id", shownResIds), "deck_cards");
    }
    setStage("financial");
  }

  async function completeFinancialStep() {
    await markStepDone("financial");
    setStage("core4");
  }

  async function completeCore4Step() {
    await markStepDone("core4");
    setStage("devotional");
  }

  async function saveDevotionalAndContinue() {
    setDevotionalSaving(true);
    try {
      const hasAnyText = devotionalAnswers.some((a) => a.trim().length > 0);
      if (hasAnyText || todaysDevotional) {
        let book = devotionalBook;
        if (!book) {
          await seedNotebooks();
          const { data } = await db().from("notebooks").select("*").eq("key", "devotional").limit(1);
          book = (data?.[0] as typeof devotionalBook) ?? null;
        }
        if (book) {
          const fields = DEVOTIONAL_PROMPTS.map((p, idx) => ({ q: p.q, a: devotionalAnswers[idx] ?? "" }));
          if (todaysDevotional) {
            await mutate(
              db().from("notes").update({ fields, updated_at: new Date().toISOString() }).eq("id", todaysDevotional.id),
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
      await markStepDone("devotional");
    } finally {
      setDevotionalSaving(false);
    }
    setStage("personal_dev");
  }

  async function loadBrief(refresh = false) {
    setBriefLoading(true);
    try {
      const res = await fetchMorningBrief(day, refresh);
      await saveCheckin(day, { daily_brief: res.daily_brief, up_next_ids: res.up_next_ids });
      setBriefText(res.daily_brief);
      setUpNextIds(res.up_next_ids);
    } catch {
      const fallbackIds = upNextIds.length ? upNextIds : fallbackUpNextIds(items, day);
      setUpNextIds(fallbackIds);
      if (!briefText) {
        setBriefText("Here's what's on your plate for today. We can change the plan together.");
      }
    } finally {
      setBriefLoading(false);
    }
  }

  async function finishMorningRitual() {
    await markStepDone("personal_dev", {
      personal_dev_done: personalDevDone,
      morning_completed_at: new Date().toISOString(),
    });
    setStage("preview");
    void loadBrief(false);
  }

  function jumpToStep(stepNum: number) {
    const target = STEPS[stepNum];
    if (target) setStage(target.stage);
  }

  const filledSegments = stage === "start" ? 0 : stageIndex(stage);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-navy/75 backdrop-blur-sm md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Morning ritual"
        onClick={(e) => e.stopPropagation()}
        className="relative flex h-dvh w-full max-w-[460px] flex-col overflow-hidden bg-bg shadow-2xl md:h-[min(840px,92dvh)] md:rounded-[30px]"
      >
        {/* 00: Morning start */}
        {stage === "start" && (
          <div className="relative isolate flex h-full flex-col text-white">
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
              className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(12,44,82,0.82)_0%,rgba(11,35,66,0.78)_52%,rgba(7,22,40,0.95)_100%)]"
            />

            <div className="px-5 pt-[max(14px,env(safe-area-inset-top))]">
              <ProgressSegments filled={0} onJump={jumpToStep} />
              <div className="mt-4 flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-full bg-white/15 text-white">
                  <HelmCompass className="size-[18px]" />
                </span>
                <p className="text-[15px] font-bold">
                  Morning <span className="font-normal text-white/70">· 5 steps</span>
                </p>
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={onClose}
                  aria-label="Close morning ritual"
                  className="ml-auto grid size-10 place-items-center rounded-full bg-white/12 text-white hover:bg-white/20"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-6 pt-10">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">The morning ritual</p>
              <h2 className="mt-2 text-[44px] font-bold leading-[1.04] tracking-[-0.03em] text-white">
                Good
                <br />
                morning.
              </h2>
              <p className="mt-4 max-w-[290px] text-[15px] leading-relaxed text-white/80">
                A moment to get grounded before your day gets busy.
              </p>

              <p className="mt-9 text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">
                Here&apos;s what comes first
              </p>
              <ol className="mt-3.5 space-y-2.5">
                {STEPS.map((s) => {
                  const done = currentDoneSteps.has(s.stepKey);
                  return (
                    <li key={s.stage}>
                      <button
                        type="button"
                        onClick={() => setStage(s.stage)}
                        className="group flex w-full items-center gap-3.5 rounded-xl py-1 text-left transition-opacity hover:opacity-90"
                      >
                        <span className="w-6 text-[13px] font-bold tracking-wide text-[#7BB8F5]">{s.num}</span>
                        <span className="text-[16px] font-medium text-white group-hover:underline">{s.label}</span>
                        {done && <Check className="ml-auto size-4 text-[#9CCFFF]" aria-label="Completed" />}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="shrink-0 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3">
              <button
                type="button"
                onClick={() => setStage("life_plan")}
                className="flex h-14 w-full items-center justify-between rounded-full bg-white px-6 text-[15px] font-semibold text-navy shadow-lg transition-colors hover:bg-[#F0F5FB]"
              >
                <span>Let&apos;s go</span>
                <ArrowRight className="size-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* 01: Life plan (Purpose, Value, 3 Resolutions) */}
        {stage === "life_plan" && (
          <div className="flex h-full flex-col bg-[linear-gradient(155deg,#164D8B_0%,#0D2949_42%,#08192E_100%)] text-white">
            <div className="shrink-0 px-5 pt-[max(14px,env(safe-area-inset-top))]">
              <ProgressSegments filled={1} onJump={jumpToStep} />
              <div className="mt-4 flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-full bg-white/12 text-white">
                  <HelmCompass className="size-[18px]" />
                </span>
                <p className="text-[15px] font-bold">
                  Life plan <span className="font-normal text-white/70">· 1 of 5</span>
                </p>
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={onClose}
                  aria-label="Close morning ritual"
                  className="ml-auto grid size-10 place-items-center rounded-full bg-white/12 text-white hover:bg-white/20"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <h2 className="text-[32px] font-bold leading-none tracking-[-0.025em]">Life plan</h2>
                {lifePlanCards.length > 0 && (
                  <span className="rounded-full bg-white/12 px-3 py-1 text-xs font-semibold text-white/85">
                    Card {safeCardIdx + 1} of {lifePlanCards.length}
                  </span>
                )}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-4">
              {cardsLoading || valuesLoading ? (
                <div className="h-44 rounded-[22px] bg-white/10" aria-busy="true" />
              ) : lifePlanCards.length === 0 ? (
                <div className="rounded-[22px] bg-white/10 p-6 text-center">
                  <p className="text-lg font-bold text-white">Your Life Plan deck isn&apos;t set up yet.</p>
                  <p className="mt-2 text-sm text-white/75">
                    Turn your Mission &amp; Resolutions into swipeable cards for this step.
                  </p>
                  <Link
                    href="/areas?tab=deck"
                    onClick={onClose}
                    className="mt-4 inline-flex h-10 items-center rounded-full bg-white px-5 text-sm font-semibold text-navy hover:bg-[#F0F5FB]"
                  >
                    Set up your deck
                  </Link>
                </div>
              ) : (
                <>
                  {/* Active swipeable white card */}
                  {activeLifeCard && (
                    <div
                      onPointerDown={(e) => {
                        swipeStartX.current = e.clientX;
                      }}
                      onPointerUp={(e) => {
                        if (swipeStartX.current === null) return;
                        const delta = e.clientX - swipeStartX.current;
                        swipeStartX.current = null;
                        if (delta < -40) setCardIdx((i) => Math.min(i + 1, lifePlanCards.length - 1));
                        else if (delta > 40) setCardIdx((i) => Math.max(i - 1, 0));
                      }}
                      className="rounded-[22px] bg-white p-6 text-navy shadow-xl select-none"
                    >
                      <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-primary">
                        {String(safeCardIdx + 1).padStart(2, "0")} / {activeLifeCard.label}
                      </p>

                      {activeLifeCard.kind === "value" ? (
                        <>
                          <p className="mt-2.5 text-[30px] font-bold leading-[1.15] tracking-[-0.02em] text-navy">
                            {activeLifeCard.value.name}
                          </p>
                          {activeLifeCard.value.looks_like && (
                            <p className="mt-2 text-[15px] leading-relaxed text-muted">
                              {activeLifeCard.value.looks_like}
                            </p>
                          )}
                          {values.length > 1 && (
                            <div
                              role="group"
                              aria-label="Today's value"
                              className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3"
                            >
                              {values.map((v) => {
                                const selected = v.id === activeLifeCard.value.id;
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => void saveCheckin(day, { value_id: v.id })}
                                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                                      selected
                                        ? "bg-primary text-white"
                                        : "bg-bg text-muted hover:bg-primary-soft hover:text-primary"
                                    }`}
                                  >
                                    {v.name}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          {activeLifeCard.card.title &&
                            activeLifeCard.card.title.toLowerCase() !== activeLifeCard.label.toLowerCase() && (
                              <p className="mt-2 text-[13px] font-semibold text-muted">{activeLifeCard.card.title}</p>
                            )}
                          <p className="mt-2 text-[24px] font-bold leading-[1.22] tracking-[-0.02em] text-navy">
                            {activeLifeCard.card.body}
                          </p>
                        </>
                      )}
                    </div>
                  )}

                  {/* Swipe / arrow controls */}
                  <div className="mt-3.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-label="Previous card"
                      disabled={safeCardIdx === 0}
                      onClick={() => setCardIdx((i) => Math.max(i - 1, 0))}
                      className="grid size-9 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:opacity-35"
                    >
                      <ArrowLeft className="size-4" aria-hidden="true" />
                    </button>

                    <div className="flex flex-col items-center gap-1">
                      <div className="flex items-center gap-1.5" aria-hidden="true">
                        {lifePlanCards.map((_, n) => (
                          <span
                            key={n}
                            className={`h-1.5 rounded-full transition-all ${
                              n === safeCardIdx ? "w-5 bg-white" : "w-1.5 bg-white/35"
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-[11px] font-medium text-white/70">Swipe to explore</span>
                    </div>

                    <button
                      type="button"
                      aria-label="Next card"
                      disabled={safeCardIdx >= lifePlanCards.length - 1}
                      onClick={() => setCardIdx((i) => Math.min(i + 1, lifePlanCards.length - 1))}
                      className="grid size-9 place-items-center rounded-full bg-white text-primary transition-colors hover:bg-[#E8F0FA] disabled:bg-white/15 disabled:text-white/40"
                    >
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Remaining cards preview list */}
                  <ul className="mt-4 space-y-2.5">
                    {lifePlanCards.map((item, idx) => {
                      if (idx === safeCardIdx) return null;
                      const num = String(idx + 1).padStart(2, "0");
                      const heading =
                        item.kind === "value"
                          ? item.value.name
                          : item.card.title?.trim() || item.card.body.slice(0, 48);
                      const sub =
                        item.kind === "value"
                          ? item.value.looks_like
                          : item.card.title?.trim()
                            ? item.card.body
                            : "";
                      return (
                        <li key={`${item.kind}-${idx}`}>
                          <button
                            type="button"
                            onClick={() => setCardIdx(idx)}
                            className="flex w-full items-center gap-3 rounded-[18px] border border-white/10 bg-white/[0.08] px-4 py-3 text-left transition-colors hover:bg-white/[0.14]"
                          >
                            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#0A1E36] text-[11px] font-bold text-[#7BB8F5]">
                              {num}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#9CCFFF]">
                                {item.label}
                              </p>
                              <p className="truncate text-[14px] font-bold text-white">{heading}</p>
                              {sub && <p className="line-clamp-2 text-xs text-white/70">{sub}</p>}
                            </div>
                            <ArrowRight className="size-4 shrink-0 text-[#7BB8F5]" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>

            <div className="shrink-0 space-y-3 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2">
              {activeLifeCard && activeLifeCard.kind !== "value" && (() => {
                const liveCard = cards.find((c) => c.id === activeLifeCard.card.id) ?? activeLifeCard.card;
                const saved = Boolean(liveCard.saved_at);
                return (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-medium text-white/80">
                      {saved ? "Saved to Lines that hit" : "Save this to Lines that hit"}
                    </span>
                    <button
                      type="button"
                      aria-pressed={saved}
                      aria-label={saved ? "Unsave this line" : "Save this line"}
                      onClick={() =>
                        void mutate(
                          db()
                            .from("deck_cards")
                            .update({ saved_at: saved ? null : new Date().toISOString() })
                            .eq("id", liveCard.id),
                          "deck_cards",
                        )
                      }
                      className={`grid size-11 place-items-center rounded-full transition-colors ${
                        saved ? "bg-white text-primary" : "bg-white/12 text-white hover:bg-white/20"
                      }`}
                    >
                      <Heart className="size-5" fill={saved ? "currentColor" : "none"} aria-hidden="true" />
                    </button>
                  </div>
                );
              })()}

              <button
                type="button"
                onClick={() => void completeLifePlanStep()}
                className="flex h-14 w-full items-center justify-between rounded-full bg-white px-6 text-[15px] font-semibold text-navy shadow-lg transition-colors hover:bg-[#F0F5FB]"
              >
                <span>Continue</span>
                <ArrowRight className="size-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* 02: Financial vision */}
        {stage === "financial" && (
          <LightStepShell
            filled={2}
            stepLabel="2 of 5"
            title="Financial vision"
            subtitle="Remember what you're building toward."
            onClose={onClose}
            onJump={jumpToStep}
            closeBtnRef={closeBtnRef}
            ctaLabel="Continue"
            onCta={() => void completeFinancialStep()}
          >
            {financialCards.length > 0 ? (
              financialCards.map((fc, i) => (
                <article key={fc.id} className="rounded-[20px] border border-line bg-white p-5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary">
                    {i === 0 ? "Financial vision" : fc.title || "Focus"}
                  </p>
                  {fc.title && i === 0 && (
                    <h3 className="mt-1.5 text-[18px] font-bold leading-snug text-navy">{fc.title}</h3>
                  )}
                  <p className={`text-[15px] leading-relaxed ${fc.title && i === 0 ? "mt-1.5 text-muted" : "mt-1.5 font-semibold text-navy"}`}>
                    {fc.body}
                  </p>
                </article>
              ))
            ) : financialDoc && stripHtml(financialDoc.body).trim() ? (
              <article className="rounded-[20px] border border-line bg-white p-5">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary">Financial vision</p>
                <h3 className="mt-1.5 text-[18px] font-bold leading-snug text-navy">{financialDoc.title}</h3>
                <p className="mt-2 line-clamp-6 whitespace-pre-line text-[14px] leading-relaxed text-muted">
                  {stripHtml(financialDoc.body).trim()}
                </p>
              </article>
            ) : (
              <article className="rounded-[20px] border border-line bg-white p-5">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary">Financial vision</p>
                <h3 className="mt-1.5 text-[18px] font-bold leading-snug text-navy">
                  Add your Financial vision cards in Life Plan.
                </h3>
                <p className="mt-1.5 text-sm text-muted">
                  Keep your long-term target and weekly money rhythm front and center each morning.
                </p>
                <Link
                  href="/areas?tab=deck"
                  onClick={onClose}
                  className="mt-3 inline-flex text-xs font-semibold text-primary hover:underline"
                >
                  Open Life Plan deck →
                </Link>
              </article>
            )}

            <div className="rounded-[20px] bg-primary-soft p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary">Question for today</p>
              <p className="mt-1.5 text-[16px] font-bold leading-snug text-navy">
                What choice would support this vision today?
              </p>
            </div>
          </LightStepShell>
        )}

        {/* 03: Core 4 review */}
        {stage === "core4" && (
          <LightStepShell
            filled={3}
            stepLabel="3 of 5"
            title="Core 4 review"
            subtitle="Decide how to show up in each area today."
            onClose={onClose}
            onJump={jumpToStep}
            closeBtnRef={closeBtnRef}
            ctaLabel="Continue"
            onCta={() => void completeCore4Step()}
          >
            {coreAreas.length > 0 ? (
              <ol className="space-y-3">
                {coreAreas.map((area, idx) => (
                  <li key={area.id} className="flex items-start gap-3.5 rounded-[20px] border border-line bg-white p-4">
                    <span className="mt-0.5 grid h-8 w-10 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[16px] font-bold leading-snug text-navy">{area.name}</h3>
                      <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{area.line}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="rounded-[20px] border border-line bg-white p-5">
                <p className="text-sm font-semibold text-navy">Set up your Core 4 areas in Life Plan.</p>
                <p className="mt-1 text-sm text-muted">
                  Each area&apos;s current focus will show up here during your morning check-in.
                </p>
              </div>
            )}
          </LightStepShell>
        )}

        {/* 04: Devotional */}
        {stage === "devotional" && (
          <LightStepShell
            filled={4}
            stepLabel="4 of 5"
            eyebrow="Take a moment"
            title="Devotional"
            subtitle="Reflect before the day picks up."
            heroArt={`/brand/today/${devArt.name}.jpg`}
            onClose={onClose}
            onJump={jumpToStep}
            closeBtnRef={closeBtnRef}
            ctaLabel={devotionalSaving ? "Saving..." : "Continue"}
            ctaDisabled={devotionalSaving}
            onCta={() => void saveDevotionalAndContinue()}
          >
            <div className="space-y-4">
              {DEVOTIONAL_PROMPTS.map((prompt, idx) => (
                <label key={prompt.q} className="block">
                  <span className="block text-[14px] font-bold text-navy">{prompt.q}</span>
                  <textarea
                    rows={2}
                    aria-label={prompt.q}
                    value={devotionalAnswers[idx] ?? ""}
                    placeholder={prompt.placeholder}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDevotionalAnswers((prev) => prev.map((x, i) => (i === idx ? val : x)));
                    }}
                    className="mt-2 block w-full resize-none rounded-[18px] border border-line bg-white px-4 py-3 text-base leading-relaxed text-navy outline-none placeholder:text-muted/75 focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </label>
              ))}
            </div>
          </LightStepShell>
        )}

        {/* 05: Personal development (check-off only in morning per D2) */}
        {stage === "personal_dev" && (
          <LightStepShell
            filled={5}
            stepLabel="5 of 5"
            title="Personal development"
            subtitle="Check off what you completed."
            onClose={onClose}
            onJump={jumpToStep}
            closeBtnRef={closeBtnRef}
            ctaLabel="Finish morning ritual"
            ctaIcon="check"
            onCta={() => void finishMorningRitual()}
          >
            <label className="flex cursor-pointer items-center gap-3.5 rounded-[20px] border border-line bg-white px-5 py-4 transition-colors hover:border-primary/40">
              <input
                type="checkbox"
                checked={personalDevDone}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setPersonalDevDone(checked);
                  void saveCheckin(day, { personal_dev_done: checked });
                }}
                className="size-5 rounded-md border-[#9FB2C7] accent-primary"
              />
              <span className="text-[16px] font-semibold text-navy">Reading or practice</span>
            </label>
            <p className="px-1 text-xs text-muted">
              Just check it off this morning. You&apos;ll capture takeaways in your evening review.
            </p>
          </LightStepShell>
        )}

        {/* 06: Morning preview */}
        {stage === "preview" && (
          <div className="flex h-full flex-col bg-bg text-navy">
            <div className="flex shrink-0 items-start justify-between px-5 pb-2 pt-[max(18px,env(safe-area-inset-top))]">
              <div>
                <h2 className="text-[26px] font-bold leading-tight tracking-[-0.02em] text-navy">Morning</h2>
                <p className="text-[13px] text-muted">Ritual complete</p>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={onClose}
                aria-label="Close morning ritual"
                className="grid size-10 place-items-center rounded-full border border-line bg-white text-muted hover:text-navy"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-5 pt-2">
              {/* Dark art recap hero */}
              <div className="relative isolate overflow-hidden rounded-[22px] bg-[#0F3F7C] px-5 py-6 text-white">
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
                  className="absolute inset-0 -z-10 bg-[linear-gradient(95deg,rgba(14,56,112,0.92)_0%,rgba(16,66,130,0.78)_55%,rgba(12,34,64,0.45)_100%)]"
                />
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#9CCFFF]">
                  <Play className="size-3 fill-current" aria-hidden="true" />
                  Morning recap
                </p>
                <h3 className="mt-1.5 text-[34px] font-bold leading-[1.06] tracking-[-0.025em]">Great start!</h3>
                <p className="mt-1.5 text-[14px] text-white/85">Your morning ritual is complete.</p>
              </div>

              {/* Helm brief */}
              <div className="flex items-start gap-3">
                <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-full bg-primary text-white">
                  <HelmCompass className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary">Helm</p>
                    <button
                      type="button"
                      disabled={briefLoading}
                      onClick={() => void loadBrief(true)}
                      aria-label="Refresh daily brief"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-primary disabled:opacity-50"
                    >
                      <RefreshCw className={`size-3 ${briefLoading ? "animate-spin" : ""}`} aria-hidden="true" />
                      Refresh
                    </button>
                  </div>
                  {briefLoading && !briefText ? (
                    <div className="mt-2 space-y-1.5" aria-busy="true">
                      <div className="h-3.5 w-11/12 rounded-full bg-line/70" />
                      <div className="h-3.5 w-3/4 rounded-full bg-line/70" />
                    </div>
                  ) : (
                    <p className="mt-1 text-[15px] leading-relaxed text-navy">
                      {briefText ||
                        checkin?.daily_brief ||
                        "Here's what's on your plate for today. We can change the plan together."}
                    </p>
                  )}
                </div>
              </div>

              {/* Up next (up to 4 tasks with Swap) */}
              <UpNextList
                items={items}
                upNextIds={upNextIds.length ? upNextIds : checkin?.up_next_ids}
                day={day}
                onUpNextChange={setUpNextIds}
              />
            </div>

            <div className="shrink-0 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex h-14 w-full items-center justify-between rounded-full bg-primary px-6 text-[15px] font-semibold text-white shadow-md transition-colors hover:bg-primary-hover"
              >
                <span>Open Today</span>
                <ArrowRight className="size-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ProgressSegments({ filled, onJump }: { filled: number; onJump: (idx: number) => void }) {
  return (
    <div className="flex gap-1.5" role="group" aria-label="Morning progress">
      {STEPS.map((s, idx) => (
        <button
          key={s.stage}
          type="button"
          aria-label={`Step ${idx + 1}: ${s.label}`}
          onClick={() => onJump(idx)}
          className="group py-1 flex-1"
        >
          <span
            className={`block h-[3px] w-full rounded-full transition-colors ${
              idx < filled ? "bg-white" : "bg-white/30 group-hover:bg-white/50"
            }`}
          />
        </button>
      ))}
    </div>
  );
}

function LightStepShell({
  filled,
  stepLabel,
  eyebrow,
  title,
  subtitle,
  heroArt,
  onClose,
  onJump,
  closeBtnRef,
  ctaLabel,
  ctaIcon = "arrow",
  ctaDisabled,
  onCta,
  children,
}: {
  filled: number;
  stepLabel: string;
  eyebrow?: string;
  title: string;
  subtitle: string;
  heroArt?: string;
  onClose: () => void;
  onJump: (idx: number) => void;
  closeBtnRef: React.RefObject<HTMLButtonElement | null>;
  ctaLabel: string;
  ctaIcon?: "arrow" | "check";
  ctaDisabled?: boolean;
  onCta: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col bg-bg text-navy">
      <div className="shrink-0 px-4 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="relative isolate overflow-hidden rounded-[24px] bg-[linear-gradient(155deg,#164D8B_0%,#0D2949_52%,#08192E_100%)] px-4 pb-5 pt-3.5 text-white">
          {heroArt && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={heroArt}
                alt=""
                draggable={false}
                className="absolute inset-0 -z-20 size-full object-cover object-[70%_22%]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 -z-10 bg-[linear-gradient(95deg,rgba(14,56,112,0.92)_0%,rgba(15,54,104,0.74)_58%,rgba(8,26,48,0.52)_100%)]"
              />
            </>
          )}
          <ProgressSegments filled={filled} onJump={onJump} />
          <div className="mt-3 flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-full bg-white/15 text-white">
              <HelmCompass className="size-4" />
            </span>
            <p className="text-[14px] font-bold">
              Morning <span className="font-normal text-white/75">· {stepLabel}</span>
            </p>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close morning ritual"
              className="ml-auto grid size-9 place-items-center rounded-full bg-white/12 text-white hover:bg-white/20"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          {eyebrow && (
            <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">{eyebrow}</p>
          )}
          <h2 className={`${eyebrow ? "mt-1" : "mt-4"} text-[30px] font-bold leading-[1.1] tracking-[-0.025em]`}>
            {title}
          </h2>
          <p className="mt-1.5 text-[14px] text-white/80">{subtitle}</p>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 pb-5 pt-4">{children}</div>

      <div className="shrink-0 px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-2">
        <button
          type="button"
          disabled={ctaDisabled}
          onClick={onCta}
          className="flex h-14 w-full items-center justify-between rounded-full bg-primary px-6 text-[15px] font-semibold text-white shadow-md transition-colors hover:bg-primary-hover disabled:opacity-60"
        >
          <span>{ctaLabel}</span>
          {ctaIcon === "check" ? <Check className="size-5" aria-hidden="true" /> : <ArrowRight className="size-5" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
