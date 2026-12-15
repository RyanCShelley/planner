"use client";

// Helm, the hub (Ryan, 2026-12-15): where he works on himself and starts the day. Life Plan, Start the day,
// Disciplines, Today's three, End the day, and what's due, overdue or not scheduled yet. There is no Inbox:
// a task with no date waits here (the oldest few) and in Tasks under "No date".

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { TodaySummary } from "@/components/today-summary";
import { TodayThree } from "@/components/today-three";
import { DeckPlayer, DeckRing } from "@/components/life-deck";
import { EndDay, EndDayCard, StartDay } from "@/components/start-end-day";
import { TodayDisciplines } from "@/components/disciplines";
import { ItemSheet } from "@/components/item-sheet";
import { useAreas, useDayPicks, useItems } from "@/lib/data";
import { nextMonday, today, weekStart } from "@/lib/dates";
import { fmtFullDate } from "@/lib/fmt";
import { moveTask, onDay } from "@/lib/task-moves";
import { isListed } from "@/lib/tasks-view";
import { inWeek } from "@/lib/when";
import type { Item } from "@/lib/types";

const SHOWN = 4;
const small = "inline-flex h-8 shrink-0 items-center rounded-[var(--radius-control)] border border-line bg-white px-2.5 text-xs font-semibold text-navy hover:bg-surface-muted";

function NotScheduled({ items, onOpen }: { items: Item[]; onOpen: (i: Item) => void }) {
  const t = today();
  const oldest = [...items].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, SHOWN);
  return (
    <section aria-labelledby="not-scheduled" className="rounded-[var(--radius-card)] border border-line bg-white p-3.5">
      <div className="flex items-center gap-2">
        <h2 id="not-scheduled" className="text-[15px] font-semibold text-navy">Not scheduled yet</h2>
        <span className="rounded-md bg-surface-muted px-1.5 text-xs font-semibold text-muted">{items.length}</span>
        {items.length > 0 && <Link href="/actions?show=nodate" className="ml-auto text-xs font-medium text-primary hover:underline">See all in Tasks ›</Link>}
      </div>
      {items.length === 0 ? <p className="mt-1 text-sm text-muted">Every task has a day.</p> : (
        <ul className="mt-1 divide-y divide-[var(--surface-muted)]">
          {oldest.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-2 py-2">
              <button type="button" onClick={() => onOpen(i)} className="min-w-0 flex-1 truncate text-left text-sm text-navy hover:underline max-sm:basis-full">{i.title}</button>
              <div className="flex gap-1.5">
                <button type="button" className={small} onClick={() => void moveTask(i, inWeek(weekStart(t)), "Planned for this week")}>This week</button>
                <button type="button" className={small} onClick={() => void moveTask(i, inWeek(nextMonday(t)), "Planned for next week")}>Next week</button>
                <label className={`${small} relative cursor-pointer`} title="Pick a day">
                  <CalendarPlus className="size-4" aria-hidden="true" /><span className="sr-only">Pick a day for {i.title}</span>
                  <input type="date" min={t} onChange={(e) => e.target.value && void moveTask(i, { ...onDay(e.target.value), due_window: null })}
                    className="absolute inset-0 cursor-pointer opacity-0" />
                </label>
              </div>
            </li>
          ))}
        </ul>
      )}
      {items.length > SHOWN && <p className="mt-1 text-xs text-muted">The {SHOWN} oldest. The rest are in Tasks under No date.</p>}
    </section>
  );
}

export default function HelmPage() {
  const t = today();
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const [playing, setPlaying] = useState(false);
  const [closing, setClosing] = useState(false);
  // The evening prompt links here with ?close=1.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("close") === "1") setClosing(true);
  }, []);

  const { areas } = useAreas();
  const { items } = useItems();
  const picks = useDayPicks(t);
  const pickIds = useMemo(() => new Set(picks.map((p) => p.id)), [picks]);
  const listed = useMemo(() => items.filter(isListed), [items]);
  const dueToday = listed.filter((i) => i.due_date === t);
  const overdue = listed.filter((i) => i.due_date && i.due_date < t);
  const undated = listed.filter((i) => !i.due_date);
  const openPicks = picks.filter((p) => !p.done_at);
  const candidates = [...overdue, ...dueToday].filter((i) => !pickIds.has(i.id));

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <TodaySummary notScheduled={undated.length} openToday={dueToday.length} overdue={overdue.length} dateLabel={fmtFullDate(t)} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <EndDayCard onOpen={() => setClosing(true)} />
          <DeckRing onPlay={() => setPlaying(true)} />
          <StartDay onPlayDeck={() => setPlaying(true)} />
          <TodayDisciplines />
        </div>
        <div className="space-y-4">
          <TodayThree day={t} picks={picks} candidates={candidates} areas={areas} onOpen={setOpenItem} activeId={openItem?.id} />
          {!picks.length && !candidates.length && (
            <p className="rounded-[var(--radius-card)] border border-dashed border-line bg-white p-3.5 text-sm text-muted">
              Nothing due today to pick from. Give a task a day below or in <Link href="/actions?show=nodate" className="font-medium text-primary hover:underline">Tasks</Link>.
            </p>
          )}
          <Link href="/actions?show=today" className="inline-flex h-10 items-center rounded-[var(--radius-control)] bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover">
            Go to Tasks ›
          </Link>
          <NotScheduled items={undated} onOpen={setOpenItem} />
          <button type="button" onClick={() => setClosing(true)} className="text-sm font-medium text-primary hover:underline">End the day</button>
        </div>
      </div>
      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
      <DeckPlayer open={playing} onClose={() => setPlaying(false)} />
      <EndDay open={closing} openItems={[...openPicks, ...overdue, ...dueToday].filter((i, n, all) => all.findIndex((x) => x.id === i.id) === n)}
        onClose={() => {
          setClosing(false);
          if (window.location.search.includes("close=1")) window.history.replaceState(null, "", "/helm");
        }} />
    </div>
  );
}
