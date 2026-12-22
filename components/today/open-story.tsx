"use client";

// Part 4 (D5): Open story — a full-screen swipe through the day:
// 01 Today's focus (editable right here) -> 02 Morning brief (Helm's brief) -> 03 Up next (with Swap & check-off).

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, RefreshCw, X } from "lucide-react";
import { HelmCompass } from "@/components/brand/helm-compass";
import { UpNextList } from "@/components/morning/up-next-list";
import { EditText } from "@/components/plan-ui";
import { artOf } from "@/lib/art";
import { saveCheckin } from "@/lib/data";
import { fetchMorningBrief } from "@/lib/integrations";
import type { DayCheckin, Item } from "@/lib/types";

const SLIDE_LABELS = ["Today's focus", "Daily brief", "Up next"] as const;

export function OpenStory({
  day,
  focus,
  checkin,
  items,
  counts,
  onClose,
}: {
  day: string;
  focus: string;
  checkin: DayCheckin | null;
  items: Item[];
  counts: string;
  onClose: () => void;
}) {
  const art = artOf(day);
  const [slide, setSlide] = useState(0);
  const [brief, setBrief] = useState(checkin?.daily_brief ?? "");
  const [upNextIds, setUpNextIds] = useState<string[]>(checkin?.up_next_ids ?? []);
  const [refreshing, setRefreshing] = useState(false);
  const swipeX = useRef<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    if (checkin?.daily_brief && !brief) setBrief(checkin.daily_brief);
    if (checkin?.up_next_ids?.length && upNextIds.length === 0) setUpNextIds(checkin.up_next_ids);
  }, [checkin?.daily_brief, checkin?.up_next_ids, brief, upNextIds.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target?.tagName === "TEXTAREA" || target?.tagName === "INPUT";
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (typing) return;
      if (e.key === "ArrowRight") setSlide((s) => Math.min(s + 1, SLIDE_LABELS.length - 1));
      if (e.key === "ArrowLeft") setSlide((s) => Math.max(s - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function refreshBrief() {
    setRefreshing(true);
    try {
      const res = await fetchMorningBrief(day, true);
      await saveCheckin(day, { daily_brief: res.daily_brief, up_next_ids: res.up_next_ids });
      setBrief(res.daily_brief);
      setUpNextIds(res.up_next_ids);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-navy/80 backdrop-blur-sm md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Today's story"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          const tag = (e.target as HTMLElement | null)?.tagName;
          if (tag === "TEXTAREA" || tag === "INPUT" || tag === "BUTTON") return;
          swipeX.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (swipeX.current === null) return;
          const dx = e.clientX - swipeX.current;
          swipeX.current = null;
          if (dx < -48) setSlide((s) => Math.min(s + 1, SLIDE_LABELS.length - 1));
          else if (dx > 48) setSlide((s) => Math.max(s - 1, 0));
        }}
        className="relative isolate flex h-dvh w-full max-w-[460px] flex-col overflow-hidden bg-[#0B2340] text-white shadow-2xl md:h-[min(820px,90dvh)] md:rounded-[30px]"
      >
        {/* Background art / deep navy wash */}
        {slide === 0 ? (
          <>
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
              className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(12,44,82,0.82)_0%,rgba(14,52,98,0.72)_50%,rgba(7,22,40,0.94)_100%)]"
            />
          </>
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[linear-gradient(155deg,#164D8B_0%,#0D2949_45%,#08192E_100%)]"
          />
        )}

        {/* Top 3-segment progress bar + header */}
        <div className="shrink-0 px-5 pt-[max(14px,env(safe-area-inset-top))]">
          <div className="flex gap-1.5" role="group" aria-label="Story slides">
            {SLIDE_LABELS.map((label, idx) => (
              <button
                key={label}
                type="button"
                aria-label={`${idx + 1}. ${label}`}
                aria-current={slide === idx ? "step" : undefined}
                onClick={() => setSlide(idx)}
                className="flex-1 py-1"
              >
                <span
                  className={`block h-[3px] w-full rounded-full ${
                    idx <= slide ? "bg-white" : "bg-white/30"
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="mt-3.5 flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-full bg-white/15 text-white">
              <HelmCompass className="size-[18px]" />
            </span>
            <p className="text-[15px] font-bold">
              {SLIDE_LABELS[slide]}{" "}
              <span className="font-normal text-white/70">
                · {slide + 1} of {SLIDE_LABELS.length}
              </span>
            </p>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close story"
              className="ml-auto grid size-10 place-items-center rounded-full bg-white/12 text-white hover:bg-white/20"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Slide body */}
        <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto px-6 py-6">
          {slide === 0 && (
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">
                01 / Today&apos;s focus
              </p>
              <EditText
                wrap
                value={focus}
                label="Today's focus"
                placeholder="What matters most today?"
                onSave={(v) => void saveCheckin(day, { daily_focus: v.trim().slice(0, 200) || null })}
                className="mt-3 block w-full resize-none overflow-hidden bg-transparent text-[34px] font-bold leading-[1.12] tracking-[-0.025em] text-white outline-none placeholder:text-white/65 focus:rounded-xl focus:ring-2 focus:ring-white/50"
              />
              <p className="mt-4 text-sm text-white/75">Tap the headline above anytime to adjust your focus.</p>
              <p className="mt-8 text-xs text-white/60">
                {art.title} · {art.artist}, {art.date}
              </p>
            </div>
          )}

          {slide === 1 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">
                  02 / Daily brief
                </p>
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={() => void refreshBrief()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
                >
                  <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
                  {brief ? "Refresh" : "Write brief"}
                </button>
              </div>

              <div className="rounded-[22px] border border-white/15 bg-white/10 p-6 backdrop-blur-sm">
                <p className="text-[24px] font-bold leading-[1.3] tracking-[-0.02em] text-white">
                  {brief || checkin?.daily_brief || counts || "Finish your Morning ritual or tap Write brief for Helm's daily summary."}
                </p>
              </div>
            </div>
          )}

          {slide === 2 && (
            <div className="space-y-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">03 / Up next</p>
              <UpNextList
                items={items}
                upNextIds={upNextIds.length ? upNextIds : checkin?.up_next_ids}
                day={day}
                onUpNextChange={setUpNextIds}
                variant="dark"
              />
            </div>
          )}
        </div>

        {/* Bottom navigation */}
        <div className="flex shrink-0 items-center gap-3 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2">
          <button
            type="button"
            aria-label="Previous slide"
            disabled={slide === 0}
            onClick={() => setSlide((s) => Math.max(s - 1, 0))}
            className="grid size-12 shrink-0 place-items-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/20 disabled:opacity-35"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </button>

          {slide < SLIDE_LABELS.length - 1 ? (
            <button
              type="button"
              onClick={() => setSlide((s) => Math.min(s + 1, SLIDE_LABELS.length - 1))}
              className="flex h-12 flex-1 items-center justify-between rounded-full bg-white px-6 text-[15px] font-semibold text-navy shadow-lg transition-colors hover:bg-[#F0F5FB]"
            >
              <span>Next: {SLIDE_LABELS[slide + 1]}</span>
              <ArrowRight className="size-5" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="flex h-12 flex-1 items-center justify-between rounded-full bg-white px-6 text-[15px] font-semibold text-navy shadow-lg transition-colors hover:bg-[#F0F5FB]"
            >
              <span>Back to Today</span>
              <ArrowRight className="size-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
