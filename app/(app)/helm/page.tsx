"use client";

// Helm, the hub (redesign, Ryan 2026-12-16): a calmer daily layout, top to bottom.
// 1. Greeting, "At the Helm", Focus for the Day, Task Overview (four counts that open Tasks).
// 2. Start the day (left) and the Life Plan card (right), equal height on the Mac, stacked on iPhone.
// 3. The Discipline Track, full width.
// 4. The Daily Review (End the day), anchored at the bottom.
// Today's three lives on the task card and in Tasks (the #1-#3 marks); the End the day flow still picks tomorrow's first.

import { useEffect, useMemo, useState } from "react";
import { TodaySummary } from "@/components/today-summary";
import { DeckPlayer, LifePlanCard } from "@/components/life-deck";
import { DailyReviewCard, EndDay, StartDay } from "@/components/start-end-day";
import { TodayDisciplines } from "@/components/disciplines";
import { useDayPicks, useItems } from "@/lib/data";
import { today } from "@/lib/dates";
import { fmtFullDate } from "@/lib/fmt";
import { isListed } from "@/lib/tasks-view";

export default function HelmPage() {
  const t = today();
  const [playing, setPlaying] = useState(false);
  const [closing, setClosing] = useState(false);
  // The evening prompt links here with ?close=1.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("close") === "1") setClosing(true);
  }, []);

  const { items } = useItems();
  const picks = useDayPicks(t);
  const listed = useMemo(() => items.filter(isListed), [items]);
  const dueToday = listed.filter((i) => i.due_date === t);
  const overdue = listed.filter((i) => i.due_date && i.due_date < t);
  const undated = listed.filter((i) => !i.due_date);
  const openPicks = picks.filter((p) => !p.done_at);

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10 md:space-y-6">
      <TodaySummary notScheduled={undated.length} openToday={dueToday.length} overdue={overdue.length} dateLabel={fmtFullDate(t)} />
      <div className="grid items-stretch gap-5 md:grid-cols-2">
        <StartDay onPlayDeck={() => setPlaying(true)} />
        <LifePlanCard onPlay={() => setPlaying(true)} />
      </div>
      <TodayDisciplines />
      <DailyReviewCard onOpen={() => setClosing(true)} />
      <DeckPlayer open={playing} onClose={() => setPlaying(false)} />
      <EndDay open={closing} openItems={[...openPicks, ...overdue, ...dueToday].filter((i, n, all) => all.findIndex((x) => x.id === i.id) === n)}
        onClose={() => {
          setClosing(false);
          if (window.location.search.includes("close=1")) window.history.replaceState(null, "", "/helm");
        }} />
    </div>
  );
}
