"use client";

// The Life Plan deck (Ryan, 2026-12-15): a short Stories-style stack he reads each morning. Tap the right side
// (or →) to go on, the left (or ←) to go back, hold to pause; ♥ saves a line. Reaching the end marks the deck
// read for the day, which feeds the streak and ticks "Read my Life Plan" in Start the day.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Heart, Play, ShipWheel, X } from "lucide-react";
import { db, mutate, saveCheckin, seedValues, useAreas, useCheckins, useCurrentFocuses, useDeckCards, useLifeValues, useProjects } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { buildStack, deckStreak, valueOfDay, type CoreLine, type Slide } from "@/lib/deck";
import { stripHtml } from "@/lib/text";
import { AreaIcon } from "@/lib/icons";
import type { DeckCard, LifeValue } from "@/lib/types";

const SLIDE_MS = 9000;

const KIND_LABEL: Record<DeckCard["kind"], string> = { mission: "Mission", resolution: "Resolution", financial: "Financial Focus" };
const BG: Record<string, string> = {
  mission: "radial-gradient(120% 80% at 20% 10%, #2D7FD3 0, #0B2436 60%)",
  resolution: "radial-gradient(120% 80% at 85% 5%, #5B93C7 0, #34526E 42%, #0B2436 100%)",
  financial: "radial-gradient(120% 80% at 10% 100%, #5AA7E8 0, #1F5688 45%, #0B2436 100%)",
  value: "radial-gradient(120% 90% at 80% 0%, #F2B705 0, #755700 45%, #14293F 100%)",
  core: "radial-gradient(120% 80% at 50% 0%, #3A6EA5 0, #0B2436 70%)",
  finish: "linear-gradient(180deg, #0B2436, #123A57)",
};

/** Everything the deck needs for today, shared by the Today card and the player. */
export function useDeckToday() {
  const day = today();
  const { cards, loading } = useDeckCards();
  const { values, loading: valuesLoading } = useLifeValues();
  const { checkins } = useCheckins(addDays(day, -400));
  const { areas } = useAreas();
  const { focuses } = useCurrentFocuses();
  const { projects } = useProjects();
  const seeded = useRef(false);
  useEffect(() => {
    if (!valuesLoading && values.length === 0 && !seeded.current) {
      seeded.current = true;
      void seedValues();
    }
  }, [valuesLoading, values.length]);

  const checkin = checkins.find((c) => c.day === day) ?? null;
  const core: CoreLine[] = useMemo(() => areas.filter((a) => a.name !== "General").slice(0, 4).map((a) => {
    const focus = stripHtml(focuses.find((f) => f.area_id === a.id)?.body ?? "").split("\n").map((l) => l.trim()).find(Boolean);
    const project = projects.find((p) => p.area_id === a.id && p.status === "active");
    return { id: a.id, name: a.name, icon: a.icon, line: (focus ?? project?.title ?? "").slice(0, 90) };
  }), [areas, focuses, projects]);
  const stack = useMemo(() => buildStack({ cards, values, chosenValueId: checkin?.value_id, core, day }),
    [cards, values, checkin?.value_id, core, day]);
  return {
    day, cards, values, checkin, checkins, stack, core, areas, loading: loading || valuesLoading,
    streak: deckStreak(checkins, day), value: valueOfDay(values, day, checkin?.value_id),
  };
}

type PreviewKey = "mission" | "value" | "financial" | "core";
const PREVIEW_TABS: { key: PreviewKey; label: string; short: string }[] = [
  { key: "mission", label: "Mission", short: "Mission" },
  { key: "value", label: "Value of the Day", short: "Value" },
  { key: "financial", label: "Financial Focus", short: "Finances" },
  { key: "core", label: "Core 4", short: "Core 4" },
];
const RATING: Record<1 | 2 | 3, { face: string; word: string }> = { 1: { face: "😞", word: "Rough" }, 2: { face: "😐", word: "Okay" }, 3: { face: "🙂", word: "Good" } };

/** The hub's Life Plan card: a look at today's stack, the core four at a glance, and Play. Fills its grid cell. */
export function LifePlanCard({ onPlay }: { onPlay: () => void }) {
  const { day, cards, checkin, checkins, stack, streak, value, core, areas, loading } = useDeckToday();
  const [tab, setTab] = useState<PreviewKey>("mission");
  const shell = "flex h-full flex-col rounded-[var(--radius-panel)] border border-line bg-white";
  if (loading) return <section aria-label="Your Life Plan" className={`${shell} min-h-64`} />;
  if (!cards.length)
    return (
      <section aria-label="Your Life Plan" className={`${shell} items-center justify-center gap-3 p-6 text-center`}>
        <Ring read={false} />
        <div>
          <h2 className="text-[15px] font-semibold text-navy">Your Life Plan deck</h2>
          <p className="mx-auto mt-1 max-w-xs text-sm text-muted">Helm turns your Mission &amp; Resolutions and Financial Focus into a one-minute daily stack.</p>
        </div>
        <Link href="/areas?tab=deck" className="inline-flex h-10 items-center rounded-[var(--radius-control)] bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover">Set up your deck</Link>
      </section>
    );

  const read = !!checkin?.deck_read_at;
  const cardOf = (kind: DeckCard["kind"]) => stack.find((s): s is Extract<Slide, { kind: "card" }> => s.kind === "card" && s.card.kind === kind)?.card;
  const mission = cardOf("mission");
  const financial = cardOf("financial");
  const tabs = PREVIEW_TABS.filter((t) => (t.key === "mission" ? mission : t.key === "value" ? value : t.key === "financial" ? financial : core.length));
  const active = tabs.find((t) => t.key === tab)?.key ?? tabs[0]?.key;
  // The latest check-in before today with ratings: how each area went last time he closed the day.
  const last = [...checkins].reverse().find((c) => c.day < day && Object.keys(c.area_ratings ?? {}).length);

  return (
    <section aria-label="Your Life Plan" className={`${shell} overflow-hidden`}>
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
        <h2 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
          <ShipWheel className="size-4 text-primary" aria-hidden="true" />Life Plan
        </h2>
        <span className="text-xs text-muted">{stack.length} cards · about a minute</span>
      </div>

      <div role="tablist" aria-label="Today's stack" className="mx-4 mt-2.5 flex gap-1 overflow-x-auto rounded-[var(--radius-control)] bg-surface-muted p-1">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={active === t.key} onClick={() => setTab(t.key)}
            className={`h-8 shrink-0 flex-1 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-colors ${active === t.key ? "bg-white text-navy shadow-sm" : "text-muted hover:text-navy"}`}>
            <span className="sm:hidden" aria-hidden="true">{t.short}</span><span className="max-sm:sr-only">{t.label}</span>
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={tabs.find((t) => t.key === active)?.label}
        className="mx-4 mt-2.5 flex min-h-40 flex-1 flex-col justify-center rounded-[var(--radius-card)] px-5 py-4 text-white"
        style={{ background: BG[active === "core" ? "core" : active ?? "mission"] }}>
        {active === "mission" && mission && (
          <>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] opacity-80">{mission.title || "Mission"}</p>
            <p className="mt-1.5 line-clamp-4 text-lg font-bold leading-snug">{mission.body}</p>
          </>
        )}
        {active === "value" && value && (
          <>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] opacity-80">Live this today</p>
            <p className="mt-1 text-3xl font-bold leading-none tracking-tight">{value.name}</p>
            {value.looks_like && <p className="mt-2 line-clamp-2 text-sm opacity-90">{value.looks_like}</p>}
          </>
        )}
        {active === "financial" && financial && (
          <>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] opacity-80">{financial.title || "Financial Focus"}</p>
            <p className="mt-1.5 line-clamp-4 text-lg font-bold leading-snug">{financial.body}</p>
          </>
        )}
        {active === "core" && (
          <>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] opacity-80">Where I&apos;m headed</p>
            <ul className="mt-1.5 space-y-1 text-sm">
              {core.map((a) => <li key={a.id} className="truncate"><b>{a.name}</b>{a.line && <span className="opacity-85"> · {a.line}</span>}</li>)}
            </ul>
          </>
        )}
      </div>

      {core.length > 0 && (
        <div className="px-4 pt-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Core 4{last ? " · last check-in" : ""}</p>
          <ul className="mt-1.5 grid grid-cols-2 gap-2">
            {core.map((c) => {
              const area = areas.find((a) => a.id === c.id);
              const raw = last?.area_ratings?.[c.id];
              const r = raw ? (last?.rating_scale === 5 || raw > 3 ? (raw >= 4 ? 3 : raw === 3 ? 2 : 1) : (raw as 1 | 2 | 3)) : undefined;
              return (
                <li key={c.id} className="flex min-w-0 items-center gap-2 rounded-[var(--radius-control)] border border-line px-2.5 py-2">
                  <AreaIcon icon={c.icon} color={area?.color} className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-navy">{c.name}</span>
                  <span className="shrink-0 text-sm" title={r ? RATING[r].word : "Not rated yet"} aria-label={r ? RATING[r].word : "Not rated yet"}>{r ? RATING[r].face : <span className="text-xs text-muted">–</span>}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-3 flex items-center gap-3 border-t border-line px-4 py-3">
        <button type="button" onClick={onPlay} aria-label="Play your Life Plan" className="shrink-0"><Ring read={read} small /></button>
        <div className="min-w-0 flex-1 text-xs">
          <p className={`font-semibold ${read ? "text-success" : "text-navy"}`}>{read ? "✓ Read today" : "Not read yet today"}</p>
          <p className="text-muted">{streak.current > 0 ? `🔥 ${streak.current} ${streak.current === 1 ? "day" : "days"} in a row` : "Start a streak today"}</p>
        </div>
        <button type="button" onClick={onPlay}
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] px-3.5 text-sm font-semibold ${read ? "border border-line text-navy hover:bg-surface-muted" : "bg-primary text-white hover:bg-primary-hover"}`}>
          <Play className="size-3.5" aria-hidden="true" />{read ? "Play again" : "Play Deck"}
        </button>
      </div>
    </section>
  );
}

function Ring({ read, small }: { read: boolean; small?: boolean }) {
  return (
    <span className={`grid place-items-center rounded-full p-[3px] ${small ? "size-11" : "size-14"}`}
      style={{ background: read ? "var(--line-strong)" : "conic-gradient(#E0A800, #5B93C7, #2474C6, #34526E, #E0A800)" }}>
      <span className="grid size-full place-items-center rounded-full border-[3px] border-white bg-navy text-white">
        <ShipWheel className="size-5" aria-hidden="true" />
      </span>
    </span>
  );
}

/** The full-screen player. */
export function DeckPlayer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { day, cards, values, checkin, stack, streak, value, loading } = useDeckToday();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [finished, setFinished] = useState(false);
  // The stack is fixed while it plays, so choosing a value doesn't reshuffle it under him.
  const [slides, setSlides] = useState<Slide[]>([]);
  useEffect(() => {
    if (open) {
      setSlides(loading ? [] : stack);
      setIndex(0);
      setFinished(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (open && !loading && slides.length === 0 && stack.length > 0) setSlides(stack);
  }, [open, loading, slides.length, stack]);

  const slide = slides[index];
  const last = index === slides.length - 1;
  const next = () => setIndex((i) => Math.min(i + 1, slides.length - 1));
  const back = () => setIndex((i) => Math.max(i - 1, 0));

  useEffect(() => {
    if (!open || paused || last || !slide) return;
    const t = setTimeout(next, SLIDE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, paused, index, last, slide]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); next(); }
      if (e.key === "ArrowLeft") back();
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, slides.length]);

  // Reaching the end marks the deck read and the resolutions shown, once.
  useEffect(() => {
    if (!open || !last || finished || !slides.length) return;
    setFinished(true);
    const shown = slides.flatMap((s) => (s.kind === "card" && s.card.kind === "resolution" && s.card.last_shown !== day ? [s.card.id] : []));
    void saveCheckin(day, { deck_read_at: checkin?.deck_read_at ?? new Date().toISOString(), value_id: checkin?.value_id ?? value?.id ?? null });
    if (shown.length) void mutate(db().from("deck_cards").update({ last_shown: day }).in("id", shown));
  }, [open, last, finished, slides, day, checkin, value]);

  if (!open || !slide) return null;
  const bg = BG[slide.kind === "card" ? slide.card.kind : slide.kind];

  return (
    <div role="dialog" aria-modal="true" aria-label="Your Life Plan" className="fixed inset-0 z-[70] flex items-center justify-center bg-navy/80 backdrop-blur-sm">
      <div className="relative flex h-full w-full flex-col overflow-hidden text-white lg:h-[min(780px,92vh)] lg:w-[430px] lg:rounded-3xl" style={{ background: bg }}>
        <div className="flex gap-1 px-3 pt-[max(14px,env(safe-area-inset-top))]" aria-hidden="true">
          {slides.map((_, n) => (
            <span key={n} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
              <span className={`block h-full bg-white ${n === index && !last ? "deck-bar" : ""}`}
                style={{ width: n < index || (n === index && last) ? "100%" : n === index ? undefined : "0%", animationDuration: `${SLIDE_MS}ms`, animationPlayState: paused ? "paused" : "running" }} />
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2 px-3.5 py-3 text-[13px] font-semibold">
          <span className="grid size-7 place-items-center rounded-full bg-white/20"><ShipWheel className="size-4" aria-hidden="true" /></span>
          {slideLabel(slide)} <span className="font-normal opacity-60">· {index + 1} of {slides.length}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid size-9 place-items-center rounded-full hover:bg-white/10"><X className="size-5" aria-hidden="true" /></button>
        </div>

        {/* Tap zones: left third back, the rest forward; holding pauses. */}
        <div className="relative flex-1"
          onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerLeave={() => setPaused(false)}>
          <button type="button" aria-label="Previous card" onClick={back} className="absolute inset-y-0 left-0 z-10 w-1/3 cursor-w-resize" />
          <button type="button" aria-label="Next card" onClick={next} className={`absolute inset-y-0 right-0 z-10 w-2/3 cursor-e-resize ${last ? "hidden" : ""}`} />
          <div className="flex h-full flex-col justify-center px-7 pb-6">
            <SlideBody slide={slide.kind === "value" && value ? { kind: "value", value } : slide} values={values} streak={streak} chosen={checkin?.value_id ?? null} day={day} />
          </div>
        </div>

        <div className="relative z-20 flex items-center gap-2.5 px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-2">
          {slide.kind === "card" && <SaveButton card={cards.find((c) => c.id === slide.card.id) ?? slide.card} />}
          {slide.kind === "value" && <ValuePicker values={values} current={value ?? slide.value} day={day} />}
          {slide.kind === "finish" && (
            <button type="button" onClick={onClose} className="h-12 flex-1 rounded-full bg-primary text-sm font-semibold text-white">Start the day →</button>
          )}
        </div>
      </div>
    </div>
  );
}

function slideLabel(slide: Slide) {
  if (slide.kind === "card") return KIND_LABEL[slide.card.kind];
  if (slide.kind === "value") return "Today's value";
  if (slide.kind === "core") return "Core four";
  return "Life Plan";
}

function SlideBody({ slide, streak, chosen, values, day }: {
  slide: Slide; streak: { current: number; best: number }; chosen: string | null; values: LifeValue[]; day: string;
}) {
  if (slide.kind === "card")
    return (
      <>
        {slide.card.title && <p className="text-xs font-bold uppercase tracking-[0.14em] opacity-80">{slide.card.title}</p>}
        <p className="mt-3 text-[30px] font-bold leading-[1.15] tracking-tight lg:text-[32px]">{slide.card.body}</p>
      </>
    );
  if (slide.kind === "value")
    return (
      <>
        <p className="text-xs font-bold uppercase tracking-[0.14em] opacity-80">Live this today</p>
        <p className="mt-3 text-[44px] font-bold leading-none tracking-tight">{slide.value.name}</p>
        {slide.value.looks_like && <p className="mt-4 text-lg leading-snug opacity-95">{slide.value.looks_like}</p>}
      </>
    );
  if (slide.kind === "core")
    return (
      <>
        <p className="text-xs font-bold uppercase tracking-[0.14em] opacity-80">Where I&apos;m headed</p>
        <ul className="mt-4 space-y-2.5">
          {slide.areas.map((a) => (
            <li key={a.id} className="rounded-xl bg-white/10 px-3.5 py-2.5">
              <p className="flex items-center gap-2 font-bold"><AreaIcon icon={a.icon} className="size-4" />{a.name}</p>
              {a.line && <p className="mt-0.5 text-sm opacity-85">{a.line}</p>}
            </li>
          ))}
        </ul>
      </>
    );
  const value = valueOfDay(values, day, chosen);
  const days = streak.current + (streak.current === 0 ? 1 : 0);
  return (
    <div className="text-center">
      <span className="mx-auto grid size-24 place-items-center rounded-full bg-white/10"><ShipWheel className="size-12" aria-hidden="true" /></span>
      <p className="mt-5 text-3xl font-bold">Plan read.</p>
      <p className="mt-3 text-lg">🔥 {days} {days === 1 ? "day" : "days"} in a row{streak.best > days ? `. Your best is ${streak.best}.` : "."}</p>
      {value && <p className="mt-3 text-[15px] opacity-80">Today&apos;s value: <b>{value.name}</b></p>}
    </div>
  );
}

function SaveButton({ card }: { card: DeckCard }) {
  const saved = !!card.saved_at;
  return (
    <>
      <p className="flex-1 text-xs opacity-70">{saved ? "Saved to Lines that hit" : "♥ saves this line to Lines that hit"}</p>
      <button type="button" aria-pressed={saved} aria-label={saved ? "Unsave this line" : "Save this line"}
        onClick={() => void mutate(db().from("deck_cards").update({ saved_at: saved ? null : new Date().toISOString() }).eq("id", card.id))}
        className="grid size-11 place-items-center rounded-full bg-white/15">
        <Heart className="size-5" fill={saved ? "currentColor" : "none"} aria-hidden="true" />
      </button>
    </>
  );
}

function ValuePicker({ values, current, day }: { values: LifeValue[]; current: LifeValue; day: string }) {
  return (
    <div role="group" aria-label="Today's value" className="grid flex-1 grid-cols-3 gap-1.5">
      {values.map((v) => (
        <button key={v.id} type="button" aria-pressed={v.id === current.id} onClick={() => void saveCheckin(day, { value_id: v.id })}
          className={`rounded-lg border px-2 py-2 text-xs ${v.id === current.id ? "border-white bg-white font-bold text-[#755700]" : "border-white/40 opacity-80"}`}>
          {v.name}
        </button>
      ))}
    </div>
  );
}

