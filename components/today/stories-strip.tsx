"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Flame,
  FolderKanban,
  MessageCircle,
  Sparkles,
  X,
} from "lucide-react";
import { openAskHelm } from "@/lib/data";
import { sendToHelm } from "@/lib/helm-chat";
import type { FeedHighlight, TodayStoryCategory, TodayStoryDeck } from "@/lib/today-stories";

function categoryIcon(cat: TodayStoryCategory) {
  switch (cat) {
    case "focus":
      return <Compass className="size-3.5" aria-hidden="true" />;
    case "resolutions":
      return <Sparkles className="size-3.5" aria-hidden="true" />;
    case "bible":
      return <BookOpen className="size-3.5" aria-hidden="true" />;
    case "growth":
      return <Flame className="size-3.5" aria-hidden="true" />;
    case "projects":
      return <FolderKanban className="size-3.5" aria-hidden="true" />;
  }
}

const SEEN_KEY_PREFIX = "helm:stories:seen:";

/**
 * Concept 1 Story Strip: Facebook-style portrait Story cards for Today's Focus,
 * Resolutions (grouped by section), Bible Study highlights, Personal Dev, and Project Focus.
 */
export function StoriesStrip({
  day,
  decks,
  onOpenTodayStory,
  onOpenMorning,
  externalOpenDeckId,
  onClearExternalOpen,
}: {
  day: string;
  decks: TodayStoryDeck[];
  onOpenTodayStory: () => void;
  onOpenMorning: () => void;
  externalOpenDeckId?: string | null;
  onClearExternalOpen?: () => void;
}) {
  const [seen, setSeen] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.sessionStorage.getItem(`${SEEN_KEY_PREFIX}${day}`);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [active, setActive] = useState<{ deckIndex: number; slideIndex: number } | null>(null);

  // Non-focus decks are read in the shared Story Reader modal; Today's Focus uses OpenStory.
  const readerDecks = decks.filter((d) => d.category !== "focus");

  function markSeen(deckId: string) {
    setSeen((prev) => {
      if (prev[deckId]) return prev;
      const next = { ...prev, [deckId]: true };
      try {
        window.sessionStorage.setItem(`${SEEN_KEY_PREFIX}${day}`, JSON.stringify(next));
      } catch {
        // Storage unavailable; keep in memory.
      }
      return next;
    });
  }

  function openDeck(deck: TodayStoryDeck) {
    markSeen(deck.id);
    if (deck.category === "focus") {
      onOpenTodayStory();
      return;
    }
    const idx = readerDecks.findIndex((d) => d.id === deck.id);
    if (idx >= 0) setActive({ deckIndex: idx, slideIndex: 0 });
  }

  useEffect(() => {
    if (!externalOpenDeckId) return;
    const target = decks.find((d) => d.id === externalOpenDeckId);
    if (target) openDeck(target);
    onClearExternalOpen?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalOpenDeckId]);

  function step(dir: -1 | 1) {
    setActive((curr) => {
      if (!curr) return null;
      const deck = readerDecks[curr.deckIndex];
      if (!deck) return null;
      const nextSlide = curr.slideIndex + dir;
      if (nextSlide >= 0 && nextSlide < deck.slides.length) {
        return { deckIndex: curr.deckIndex, slideIndex: nextSlide };
      }
      const nextDeckIdx = curr.deckIndex + dir;
      if (nextDeckIdx >= 0 && nextDeckIdx < readerDecks.length) {
        const nextDeck = readerDecks[nextDeckIdx];
        markSeen(nextDeck.id);
        return { deckIndex: nextDeckIdx, slideIndex: dir === 1 ? 0 : nextDeck.slides.length - 1 };
      }
      return null;
    });
  }

  return (
    <>
      <section aria-label="Your stories" className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-white py-3 shadow-[0_1px_2px_rgba(16,35,55,0.03)]">
        <div className="mb-2 flex items-center justify-between gap-2 px-3.5 md:px-4">
          <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted">
            Focus · Resolutions · Highlights
          </span>
          <button
            type="button"
            onClick={onOpenMorning}
            className="text-xs font-semibold text-primary hover:underline"
          >
            Morning ritual
          </button>
        </div>

        <div className="flex gap-2.5 overflow-x-auto px-3.5 pb-1 [scrollbar-width:none] md:px-4">
          {decks.map((deck) => {
            const isSeen = Boolean(seen[deck.id]);
            const isFocus = deck.category === "focus";
            return (
              <button
                key={deck.id}
                type="button"
                aria-label={isFocus ? "Open story" : `${deck.cardTitle}, ${deck.subtitle}`}
                onClick={() => openDeck(deck)}
                className="group relative h-[164px] w-[108px] shrink-0 overflow-hidden rounded-2xl border border-line bg-navy text-left shadow-xs transition active:scale-[0.98] md:h-[172px] md:w-[116px]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={deck.coverImage}
                  alt=""
                  draggable={false}
                  className="absolute inset-0 size-full object-cover transition duration-300 group-hover:scale-105"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-b from-navy/35 via-navy/20 to-navy/92"
                />

                {/* Top-left ringed category badge */}
                <span
                  className={`absolute left-2.5 top-2.5 grid size-8 place-items-center rounded-full p-[2px] ${
                    isSeen ? "bg-white/40" : `bg-gradient-to-tr ${deck.ringColor}`
                  }`}
                >
                  <span className={`grid size-full place-items-center rounded-full ${deck.badgeBg} text-white`}>
                    {categoryIcon(deck.category)}
                  </span>
                </span>

                {/* Slide count badge */}
                {!isFocus && (
                  <span className="absolute right-2 top-2.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                    {deck.slides.length}
                  </span>
                )}

                {/* Bottom title + subtitle */}
                <div className="absolute inset-x-2.5 bottom-2.5">
                  <div className="line-clamp-2 text-[12.5px] font-bold leading-tight text-white drop-shadow-xs">
                    {deck.cardTitle}
                  </div>
                  <div className="mt-0.5 truncate text-[10.5px] font-medium text-white/80">
                    {isFocus ? (deck.slides[0]?.title || deck.subtitle) : deck.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {active && readerDecks[active.deckIndex] && (
        <StoryReaderDialog
          decks={readerDecks}
          deckIndex={active.deckIndex}
          slideIndex={active.slideIndex}
          onSelectDeck={(idx) => {
            const target = readerDecks[idx];
            if (target) markSeen(target.id);
            setActive({ deckIndex: idx, slideIndex: 0 });
          }}
          onStep={step}
          onAskPilot={(prompt) => {
            setActive(null);
            void sendToHelm(prompt);
            openAskHelm();
          }}
          onClose={() => setActive(null)}
        />
      )}
    </>
  );
}

function StoryReaderDialog({
  decks,
  deckIndex,
  slideIndex,
  onSelectDeck,
  onStep,
  onAskPilot,
  onClose,
}: {
  decks: TodayStoryDeck[];
  deckIndex: number;
  slideIndex: number;
  onSelectDeck: (idx: number) => void;
  onStep: (dir: -1 | 1) => void;
  onAskPilot: (prompt: string) => void;
  onClose: () => void;
}) {
  const deck = decks[deckIndex];
  const slide = deck.slides[slideIndex];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") onStep(1);
      else if (e.key === "ArrowLeft") onStep(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onStep]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-navy/85 backdrop-blur-sm md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={deck.cardTitle}
        onClick={(e) => e.stopPropagation()}
        className="relative isolate flex h-dvh w-full max-w-[440px] flex-col overflow-hidden bg-[#0A223D] text-white shadow-2xl md:h-[min(820px,90dvh)] md:rounded-[30px]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={slide.image}
          alt=""
          draggable={false}
          className="absolute inset-0 -z-20 size-full object-cover opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10"
          style={{
            background:
              "linear-gradient(180deg, rgba(10,34,61,0.88) 0%, rgba(10,34,61,0.45) 42%, rgba(10,34,61,0.96) 100%)",
          }}
        />

        {/* Progress bars + Header + Section switcher */}
        <div className="relative z-10 px-4 pt-[calc(1rem+env(safe-area-inset-top))]">
          <div className="flex gap-1.5">
            {deck.slides.map((s, idx) => (
              <div key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25">
                <div
                  className={`h-full rounded-full bg-white transition-all ${
                    idx < slideIndex ? "w-full" : idx === slideIndex ? "w-full" : "w-0"
                  }`}
                />
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className={`grid size-8 shrink-0 place-items-center rounded-full ${deck.badgeBg} text-white`}>
                {categoryIcon(deck.category)}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-bold leading-tight">{deck.cardTitle}</div>
                <div className="text-[11px] text-white/75">
                  Card {slideIndex + 1} of {deck.slides.length}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close story"
              className="grid size-9 shrink-0 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {decks.length > 1 && (
            <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
              {decks.map((d, i) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectDeck(i)}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    i === deckIndex ? "bg-white text-navy" : "bg-white/15 text-white/85 hover:bg-white/25"
                  }`}
                >
                  {d.shortTitle}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Content + tap left/right zones */}
        <div className="relative z-10 flex flex-1 flex-col justify-end px-5 pb-6">
          <button
            type="button"
            onClick={() => onStep(-1)}
            aria-label="Previous card"
            className="absolute inset-y-0 left-0 w-1/3"
          />
          <button
            type="button"
            onClick={() => onStep(1)}
            aria-label="Next card"
            className="absolute inset-y-0 right-0 w-2/3"
          />

          <div className="pointer-events-none relative">
            <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-1 text-[10.5px] font-bold tracking-[0.08em] text-white/95 backdrop-blur-xs">
              {slide.eyebrow}
            </span>
            <h2 className="mt-3 text-[26px] font-bold leading-[1.15] tracking-[-0.02em] text-white">
              {slide.title}
            </h2>
            {slide.body && (
              <p className="mt-3 whitespace-pre-line text-[15.5px] leading-relaxed text-white/90">
                {slide.body}
              </p>
            )}
            {slide.footnote && <p className="mt-4 text-[12px] font-medium text-white/65">{slide.footnote}</p>}
          </div>
        </div>

        {/* Footer controls */}
        <div className="relative z-10 flex items-center justify-between gap-2 border-t border-white/15 bg-[#0A223D]/85 px-4 pb-[calc(0.9rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onStep(-1)}
              aria-label="Previous"
              className="grid size-9 place-items-center rounded-full bg-white/12 text-white hover:bg-white/20"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onStep(1)}
              aria-label="Next"
              className="grid size-9 place-items-center rounded-full bg-white/12 text-white hover:bg-white/20"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {slide.href && (
              <Link
                href={slide.href}
                onClick={onClose}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/15 px-3 text-xs font-semibold text-white hover:bg-white/25"
              >
                {slide.hrefLabel ?? "Open"}
                <ExternalLink className="size-3" aria-hidden="true" />
              </Link>
            )}
            {slide.askPrompt && (
              <button
                type="button"
                onClick={() => onAskPilot(slide.askPrompt!)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover"
              >
                <MessageCircle className="size-3.5" aria-hidden="true" />
                Ask Pilot
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Calm editorial feed card for the newest Bible Study or Personal Development highlight. */
export function HighlightFeedCard({
  highlight,
  onOpenStory,
}: {
  highlight: FeedHighlight;
  onOpenStory: (deckId: string) => void;
}) {
  const isBible = highlight.category === "bible";
  return (
    <article
      aria-label={highlight.heading}
      className="overflow-hidden rounded-[18px] border border-line bg-white shadow-[0_1px_2px_rgba(16,35,55,0.03)]"
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`grid size-8 shrink-0 place-items-center rounded-full ${
              isBible ? "bg-success-bg text-success" : "bg-reflection-bg text-reflection"
            }`}
          >
            {isBible ? <BookOpen className="size-4" aria-hidden="true" /> : <Flame className="size-4" aria-hidden="true" />}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[14px] font-bold leading-tight text-navy">{highlight.heading}</h2>
            <p className="truncate text-[11.5px] text-muted">{highlight.subheading}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onOpenStory(highlight.deckId)}
          className="shrink-0 text-xs font-semibold text-primary hover:underline"
        >
          Story
        </button>
      </div>

      <p className="line-clamp-4 px-4 py-3 text-[14px] leading-relaxed text-navy">
        {highlight.body}
      </p>

      <div className="flex items-center justify-between border-t border-line/70 px-4 py-2.5 text-xs font-semibold">
        <Link href={highlight.href} className="text-muted hover:text-navy">
          Open journal
        </Link>
        <button
          type="button"
          onClick={() => {
            void sendToHelm(highlight.askPrompt);
            openAskHelm();
          }}
          className="inline-flex items-center gap-1.5 text-primary hover:underline"
        >
          <MessageCircle className="size-3.5" aria-hidden="true" />
          Reflect with Pilot
        </button>
      </div>
    </article>
  );
}
