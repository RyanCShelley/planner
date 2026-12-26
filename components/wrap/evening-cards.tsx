"use client";

// Today footer cards for Part 5:
// - WorkdayWrapCard (weekdays only, hidden on days off / weekends; highlights at evening_time, default 4 PM)
// - EveningReviewCard (every day including weekends & days off; highlights at review_time, default 9 PM)
// - DayOffBanner (asks "Day off?" when Google Calendar shows a holiday or vacation on a weekday)

import { useEffect, useState } from "react";
import { CalendarOff, Moon, Sunset } from "lucide-react";
import { addDayOff, saveCheckin, useUserSettings } from "@/lib/data";
import type { DayCheckin } from "@/lib/types";

const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

function useMinuteNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function DayOffBanner({
  day,
  eventTitle,
}: {
  day: string;
  eventTitle: string;
}) {
  return (
    <section
      aria-label="Day off suggestion"
      className="flex flex-col gap-3 rounded-[18px] border border-[#C6DCF5] bg-primary-soft px-4 py-3.5 text-navy sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-white text-primary">
          <CalendarOff className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-navy">Day off?</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            Your calendar shows <span className="font-semibold text-navy">{eventTitle}</span>. Skip Teamwork and Workday wrap today?
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 pl-12 sm:pl-0">
        <button
          type="button"
          onClick={() => void addDayOff(day, day, eventTitle.slice(0, 80))}
          className="h-9 rounded-full bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover"
        >
          Yes, day off
        </button>
        <button
          type="button"
          onClick={() => void saveCheckin(day, { day_off_dismissed: true })}
          className="h-9 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-muted hover:text-navy"
        >
          Working today
        </button>
      </div>
    </section>
  );
}

export function EveningRitualCards({
  dayOff,
  checkin,
  onOpenWrap,
  onOpenReview,
}: {
  dayOff: boolean;
  checkin: DayCheckin | null;
  onOpenWrap: () => void;
  onOpenReview: () => void;
}) {
  const settings = useUserSettings();
  const now = useMinuteNow();
  const minsNow = now.getHours() * 60 + now.getMinutes();

  const wrapTime = (settings?.evening_time ?? "16:00").slice(0, 5);
  const reviewTime = (settings?.review_time ?? "21:00").slice(0, 5);
  const [wh, wm] = wrapTime.split(":").map(Number);
  const [rh, rm] = reviewTime.split(":").map(Number);

  const wrapped = Boolean(checkin?.wrapped_at);
  const reviewed = Boolean(checkin?.closed_at);
  const wrapDue = !dayOff && !wrapped && minsNow >= wh * 60 + wm;
  const reviewDue = !reviewed && minsNow >= rh * 60 + rm;

  return (
    <div className="space-y-2.5">
      {!dayOff && (
        <section
          aria-labelledby="workday-wrap"
          className={`flex min-h-14 items-center gap-3 rounded-[18px] border px-4 py-2.5 ${
            wrapDue
              ? "border-[#C6DCF5] bg-primary-soft"
              : "border-line bg-white"
          }`}
        >
          <Sunset className={`size-[18px] shrink-0 ${wrapDue ? "text-primary" : "text-muted"}`} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 id="workday-wrap" className="text-[13px] font-bold text-navy">Workday wrap</h2>
            <p className="text-[11px] text-muted">
              {wrapped ? "✓ Wrapped today" : wrapDue ? `Due now · Weekdays at ${clock(wrapTime)}` : `Weekdays at ${clock(wrapTime)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenWrap}
            aria-label={wrapped ? "Open Workday wrap again" : "Start Workday wrap"}
            className={
              wrapDue
                ? "h-9 rounded-full bg-primary px-4 text-xs font-semibold text-white hover:bg-primary-hover"
                : "min-h-11 px-2 text-[13px] font-semibold text-primary"
            }
          >
            {wrapDue ? "Wrap up" : "Open"}
          </button>
        </section>
      )}

      <section
        aria-labelledby="daily-review"
        className={`flex min-h-14 items-center gap-3 rounded-[18px] border px-4 py-2.5 ${
          reviewDue
            ? "border-[#F2D9A8] bg-gradient-to-r from-[#FFF6DB] to-[#FFFBEC]"
            : "border-line bg-white"
        }`}
      >
        <Moon className={`size-[18px] shrink-0 ${reviewDue ? "text-[var(--idea)]" : "text-muted"}`} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="daily-review" className="text-[13px] font-bold text-navy">Daily Review</h2>
          <p className="text-[11px] text-muted">
            {reviewed ? "✓ Day closed" : reviewDue ? `Due now · Every evening at ${clock(reviewTime)}` : `Every evening at ${clock(reviewTime)}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenReview}
          aria-label={reviewed ? "Open Daily Review again" : "Start Daily Review"}
          className={
            reviewDue
              ? "h-9 rounded-full bg-primary px-4 text-xs font-semibold text-white hover:bg-primary-hover"
              : "min-h-11 px-2 text-[13px] font-semibold text-primary"
          }
        >
          {reviewDue ? "Start review" : "Open"}
        </button>
      </section>
    </div>
  );
}
