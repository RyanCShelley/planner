"use client";

// Today, the home screen (Ryan's design, 2026-12-22): the focus card, today's disciplines, today's plan, and Ask
// Helm beside them on iPad and Mac. The morning steps and the evening review keep their current flows, opened from
// here, until their own redesigns land.

import { useEffect, useMemo, useState } from "react";
import { CalendarOff, Play } from "lucide-react";
import { AskChat, AskTitle, WHATS_NEXT } from "@/components/ask-helm";
import { ItemSheet } from "@/components/item-sheet";
import { MorningRitual } from "@/components/morning/morning-ritual";
import { MenuButton } from "@/components/nav";
import { DisciplinesRow } from "@/components/today/disciplines-row";
import { FocusCard } from "@/components/today/focus-card";
import { OpenStory } from "@/components/today/open-story";
import { PlanCard } from "@/components/today/plan-card";
import { DailyReview } from "@/components/wrap/daily-review";
import { DaysOffSheet } from "@/components/wrap/days-off-sheet";
import { DayOffBanner, EveningRitualCards } from "@/components/wrap/evening-cards";
import { WorkdayWrap } from "@/components/wrap/workday-wrap";
import { openAskHelm, useAreas, useCheckins, useDaysOff, useItems } from "@/lib/data";
import { today } from "@/lib/dates";
import { detectHolidayEvent, isDayOff } from "@/lib/days-off";
import { replanMyDay, sendToHelm } from "@/lib/helm-chat";
import { fetchCalendarEvents, type CalendarEvent } from "@/lib/integrations";
import { countLine, headline, todayPlan, todaysEvents } from "@/lib/today";
import type { Item } from "@/lib/types";

const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
};

/** Today's Google events (both timed for display and raw for holiday detection), read again when returning. */
function useTodaysCalendar(day: string) {
  const [state, setState] = useState<{ connected: boolean; events: CalendarEvent[] | null; rawEvents: CalendarEvent[] }>({
    connected: true,
    events: null,
    rawEvents: [],
  });
  useEffect(() => {
    let live = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetchCalendarEvents(day, day).then(
        (r) => live && setState({ connected: r.connected, events: todaysEvents(r.events, day), rawEvents: r.events }),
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
  const [morning, setMorning] = useState(false);
  const [wrapOpen, setWrapOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [daysOffOpen, setDaysOffOpen] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [openItem, setOpenItem] = useState<Item | null>(null);

  const { items, loading } = useItems();
  const { areas } = useAreas();
  const { checkins, loading: checkinLoading } = useCheckins(t);
  const { daysOff } = useDaysOff();
  const calendar = useTodaysCalendar(t);

  const dayOff = useMemo(() => isDayOff(t, daysOff), [t, daysOff]);
  const plan = useMemo(() => todayPlan(items, t, dayOff), [items, t, dayOff]);
  const ready = !loading && !checkinLoading;
  const todayCheckin = useMemo(() => checkins.find((c) => c.day === t) ?? null, [checkins, t]);
  const counts = ready ? countLine(plan.teamwork.length + plan.personal.length, calendar.connected ? calendar.events?.length ?? null : null) : "";
  const focus = ready
    ? (todayCheckin?.daily_focus?.trim() || (dayOff ? "Leave room to rest." : headline(todayCheckin?.daily_focus, plan.personal)))
    : "";
  const heroLine = ready
    ? (todayCheckin?.daily_brief?.trim() ||
        (dayOff ? "It's a day off. Your personal tasks, events, and disciplines are still here." : counts))
    : "";

  const holidayEvent = useMemo(
    () => (!dayOff && !todayCheckin?.day_off_dismissed ? detectHolidayEvent(calendar.rawEvents, t) : null),
    [dayOff, todayCheckin?.day_off_dismissed, calendar.rawEvents, t],
  );

  // Deep links from notifications: ?morning=1, ?wrap=1, ?review=1, ?close=1.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("morning") === "1") setMorning(true);
    if (params.get("wrap") === "1") setWrapOpen(true);
    if (params.get("review") === "1") setReviewOpen(true);
    if (params.get("close") === "1") {
      if (isDayOff(t, daysOff)) setReviewOpen(true);
      else setWrapOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function clearParam(key: string) {
    if (window.location.search.includes(`${key}=1`)) window.history.replaceState(null, "", "/helm");
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-4 [grid-template-areas:'head'_'focus'_'disc'_'plan'_'foot'] md:max-w-none md:grid-cols-2 md:gap-5 md:[grid-template-areas:'head_head'_'focus_focus'_'disc_disc'_'plan_chat'_'foot_chat'] md:[grid-template-rows:auto_auto_auto_auto_1fr] xl:-my-8 xl:-mr-8 xl:grid-cols-[minmax(0,1fr)_377px] xl:gap-x-8 xl:[grid-template-areas:'head_chat'_'focus_chat'_'disc_chat'_'plan_chat'_'foot_chat']">
      <header className="sticky top-0 z-30 -mx-4 -mt-4 flex items-center gap-2 bg-bg/95 px-3 pb-1 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur [grid-area:head] md:static md:m-0 md:bg-transparent md:p-0 md:backdrop-blur-none xl:pt-8">
        <MenuButton />
        <div className="flex min-w-0 flex-1 flex-col md:flex-col-reverse">
          <h1 className="text-[21px] font-bold leading-6 tracking-[-0.02em] text-navy md:text-[34px] md:leading-10">Today</h1>
          <div className="flex items-center gap-1.5">
            <p className="truncate text-[11px] font-medium text-muted md:text-xs md:font-bold md:uppercase md:tracking-[0.06em]">
              {longDate(t)}{dayOff ? " · Day off" : ""}
            </p>
            <button
              type="button"
              onClick={() => setDaysOffOpen(true)}
              aria-label="Manage days off"
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary-soft md:text-[11px]"
            >
              <CalendarOff className="size-3" aria-hidden="true" />
              <span className="hidden sm:inline">{dayOff ? "Change" : "Day off"}</span>
            </button>
          </div>
        </div>
        <button type="button" onClick={() => setMorning(true)} aria-label="Morning ritual" className="group grid min-h-11 min-w-11 place-items-center">
          <span className="flex h-[38px] min-w-[38px] items-center justify-center gap-2 rounded-full border border-line bg-white text-primary group-hover:bg-primary-soft md:px-4">
            <Play className="size-4 fill-current" aria-hidden="true" /><span className="hidden text-[13px] font-semibold md:inline">Morning ritual</span>
          </span>
        </button>
      </header>

      <div className="min-w-0 space-y-3 [grid-area:focus]">
        {holidayEvent && <DayOffBanner day={t} eventTitle={holidayEvent.title} />}
        <FocusCard day={t} text={focus} line={heroLine} onOpenStory={() => setStoryOpen(true)} />
      </div>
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
      <div className="min-w-0 pb-2 [grid-area:foot] xl:pb-8">
        <EveningRitualCards
          dayOff={dayOff}
          checkin={todayCheckin}
          onOpenWrap={() => setWrapOpen(true)}
          onOpenReview={() => setReviewOpen(true)}
        />
      </div>

      <aside data-ask-docked aria-label="Ask Helm" className="hidden min-w-0 flex-col [grid-area:chat] md:flex md:h-[min(620px,calc(100dvh-4rem))] md:rounded-[18px] md:border md:border-line md:bg-white xl:sticky xl:top-0 xl:h-dvh xl:rounded-none xl:border-y-0 xl:border-r-0">
        <div className="flex h-14 shrink-0 items-center border-b border-line px-4"><AskTitle /></div>
        <AskChat />
      </aside>

      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
      <MorningRitual open={morning} onClose={() => { setMorning(false); clearParam("morning"); }} />
      <WorkdayWrap open={wrapOpen} onClose={() => { setWrapOpen(false); clearParam("wrap"); clearParam("close"); }} />
      <DailyReview open={reviewOpen} onClose={() => { setReviewOpen(false); clearParam("review"); clearParam("close"); }} />
      <DaysOffSheet open={daysOffOpen} onClose={() => setDaysOffOpen(false)} />
      {storyOpen && (
        <OpenStory
          day={t}
          focus={focus}
          checkin={todayCheckin}
          items={items}
          counts={counts}
          onClose={() => setStoryOpen(false)}
        />
      )}
    </div>
  );
}
