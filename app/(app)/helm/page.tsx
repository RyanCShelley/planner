"use client";

// Today, the home screen (Ryan's design, 2026-12-22): the focus card, today's disciplines, today's plan, and Ask
// Helm beside them on iPad and Mac. The morning steps and the evening review keep their current flows, opened from
// here, until their own redesigns land.

import { useEffect, useMemo, useRef, useState } from "react";
import { Play, X } from "lucide-react";
import { AskChat, AskTitle, WHATS_NEXT } from "@/components/ask-helm";
import { ItemSheet } from "@/components/item-sheet";
import { DeckPlayer, LifePlanCard } from "@/components/life-deck";
import { MenuButton } from "@/components/nav";
import { DailyReviewCard, EndDay, StartDay } from "@/components/start-end-day";
import { DisciplinesRow } from "@/components/today/disciplines-row";
import { FocusCard } from "@/components/today/focus-card";
import { PlanCard } from "@/components/today/plan-card";
import { openAskHelm, useAreas, useCheckins, useDayPicks, useItems } from "@/lib/data";
import { today } from "@/lib/dates";
import { replanMyDay, sendToHelm } from "@/lib/helm-chat";
import { fetchCalendarEvents, type CalendarEvent } from "@/lib/integrations";
import { isListed } from "@/lib/tasks-view";
import { countLine, headline, todayPlan, todaysEvents } from "@/lib/today";
import type { Item } from "@/lib/types";

const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
};

/** Today's Google events, read again when he comes back to the app. */
function useTodaysCalendar(day: string) {
  const [state, setState] = useState<{ connected: boolean; events: CalendarEvent[] | null }>({ connected: true, events: null });
  useEffect(() => {
    let live = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetchCalendarEvents(day, day).then(
        (r) => live && setState({ connected: r.connected, events: todaysEvents(r.events) }),
        () => live && setState((s) => ({ ...s, events: s.events ?? [] })),
      );
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", load);
    };
  }, [day]);
  return state;
}

/** The page is built ahead of time, so the date and picture wait for the browser: the build's day isn't his today. */
export default function TodayPage() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <Today /> : <div className="min-h-dvh" aria-busy="true" />;
}

function Today() {
  const t = today();
  const [playing, setPlaying] = useState(false);
  const [closing, setClosing] = useState(false);
  const [morning, setMorning] = useState(false);
  const [openItem, setOpenItem] = useState<Item | null>(null);
  // The evening prompt links here with ?close=1.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("close") === "1") setClosing(true);
  }, []);

  const { items, loading } = useItems();
  const { areas } = useAreas();
  const picks = useDayPicks(t);
  const { checkins, loading: checkinLoading } = useCheckins(t);
  const calendar = useTodaysCalendar(t);
  const plan = useMemo(() => todayPlan(items, t), [items, t]);
  const ready = !loading && !checkinLoading;
  const counts = ready ? countLine(plan.teamwork.length + plan.personal.length, calendar.connected ? calendar.events?.length ?? null : null) : "";
  const focus = ready ? headline(checkins.find((c) => c.day === t)?.daily_focus, plan.personal) : "";

  // End the day still decides everything dated today or earlier, work included.
  const due = items.filter((i) => isListed(i) && i.due_date && i.due_date <= t).sort((a, b) => a.due_date!.localeCompare(b.due_date!));
  const endItems = [...picks.filter((p) => !p.done_at), ...due].filter((i, n, all) => all.findIndex((x) => x.id === i.id) === n);

  return (
    <div className="mx-auto grid max-w-3xl gap-4 [grid-template-areas:'head'_'focus'_'disc'_'plan'_'foot'] md:max-w-none md:grid-cols-2 md:gap-5 md:[grid-template-areas:'head_head'_'focus_focus'_'disc_disc'_'plan_chat'_'foot_chat'] md:[grid-template-rows:auto_auto_auto_auto_1fr] xl:-my-8 xl:-mr-8 xl:grid-cols-[minmax(0,1fr)_377px] xl:gap-x-8 xl:[grid-template-areas:'head_chat'_'focus_chat'_'disc_chat'_'plan_chat'_'foot_chat']">
      <header className="sticky top-0 z-30 -mx-4 -mt-4 flex items-center gap-2 bg-bg/95 px-3 pb-1 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur [grid-area:head] md:static md:m-0 md:bg-transparent md:p-0 md:backdrop-blur-none xl:pt-8">
        <MenuButton />
        <div className="flex min-w-0 flex-1 flex-col md:flex-col-reverse">
          <h1 className="text-[21px] font-bold leading-6 tracking-[-0.02em] text-navy md:text-[34px] md:leading-10">Today</h1>
          <p className="text-[11px] font-medium text-muted md:text-xs md:font-bold md:uppercase md:tracking-[0.06em]">{longDate(t)}</p>
        </div>
        <button type="button" onClick={() => setMorning(true)} aria-label="Morning ritual" className="group grid min-h-11 min-w-11 place-items-center">
          <span className="flex h-[38px] min-w-[38px] items-center justify-center gap-2 rounded-full border border-line bg-white text-primary group-hover:bg-primary-soft md:px-4">
            <Play className="size-4 fill-current" aria-hidden="true" /><span className="hidden text-[13px] font-semibold md:inline">Morning ritual</span>
          </span>
        </button>
      </header>

      <div className="min-w-0 [grid-area:focus]"><FocusCard day={t} text={focus} line={counts} /></div>
      <div className="min-w-0 empty:hidden [grid-area:disc]"><DisciplinesRow /></div>
      <div className="min-w-0 space-y-3 [grid-area:plan]">
        {ready ? <PlanCard day={t} {...plan} events={calendar.events} connected={calendar.connected} counts={counts} onOpen={setOpenItem} />
          : <div className="min-h-72 rounded-[18px] border border-line bg-white" aria-busy="true" />}
        <div className="flex flex-wrap gap-2 md:hidden">
          <button type="button" onClick={() => { void sendToHelm(WHATS_NEXT); openAskHelm(); }}
            className="h-10 rounded-full border border-line bg-white px-4 text-[13px] font-semibold text-primary">What&apos;s next?</button>
          <button type="button" onClick={() => { void replanMyDay(); openAskHelm(); }}
            className="h-10 rounded-full border border-line bg-white px-4 text-[13px] font-semibold text-primary">Replan my day</button>
        </div>
      </div>
      <div className="min-w-0 pb-2 [grid-area:foot] xl:pb-8"><DailyReviewCard onOpen={() => setClosing(true)} /></div>

      <aside data-ask-docked aria-label="Ask Helm" className="hidden min-w-0 flex-col [grid-area:chat] md:flex md:h-[min(620px,calc(100dvh-4rem))] md:rounded-[18px] md:border md:border-line md:bg-white xl:sticky xl:top-0 xl:h-dvh xl:rounded-none xl:border-y-0 xl:border-r-0">
        <div className="flex h-14 shrink-0 items-center border-b border-line px-4"><AskTitle /></div>
        <AskChat />
      </aside>

      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
      {morning && <MorningSheet onClose={() => setMorning(false)} onPlayDeck={() => setPlaying(true)} covered={playing} />}
      {playing && <DeckPlayer open onClose={() => setPlaying(false)} />}
      {closing && <EndDay open openItems={endItems}
        onClose={() => {
          setClosing(false);
          if (window.location.search.includes("close=1")) window.history.replaceState(null, "", "/helm");
        }} />}
    </div>
  );
}

/** Start the day and the Life Plan deck, until the new morning steps replace them. */
function MorningSheet({ onClose, onPlayDeck, covered }: { onClose: () => void; onPlayDeck: () => void; covered: boolean }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  useEffect(() => {
    if (covered) return; // The deck is playing on top; Esc belongs to it.
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [covered, onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy/40 md:items-center md:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Morning ritual" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-bg shadow-2xl md:max-w-4xl md:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between px-5 pb-1 pt-3">
          <h2 className="text-lg font-bold text-navy">Morning ritual</h2>
          <button ref={close} type="button" onClick={onClose} aria-label="Close morning ritual" className="-mr-2 grid size-11 place-items-center rounded-full text-muted hover:bg-surface-muted"><X className="size-5" aria-hidden="true" /></button>
        </div>
        <div className="grid min-h-0 gap-4 overflow-y-auto px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-2 md:grid-cols-2">
          <StartDay onPlayDeck={onPlayDeck} />
          <LifePlanCard onPlay={onPlayDeck} />
        </div>
      </div>
    </div>
  );
}
