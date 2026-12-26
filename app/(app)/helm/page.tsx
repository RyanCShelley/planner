"use client";

// Today, the home screen (Concept 1 — Stories + Personal Feed):
// Clean header (no top + or Play clutter), quick capture strip, portrait Story cards for Today's Focus,
// Resolutions by section, Bible Study, Personal Dev & Project Focus, and a calm card-by-card personal feed.

import { useEffect, useMemo, useState } from "react";
import { CalendarOff, Mic } from "lucide-react";
import { AskChat, AskTitle } from "@/components/ask-helm";
import { HelmCompass } from "@/components/brand/helm-compass";
import { ItemSheet } from "@/components/item-sheet";
import { MorningRitual } from "@/components/morning/morning-ritual";
import { MenuButton } from "@/components/nav";
import { ArtCredit } from "@/components/today/art-credit";
import { DisciplinesRow } from "@/components/today/disciplines-row";
import { OpenStory } from "@/components/today/open-story";
import { CalendarFeedCard, PlanCard } from "@/components/today/plan-card";
import { HighlightFeedCard, StoriesStrip } from "@/components/today/stories-strip";
import { DailyReview } from "@/components/wrap/daily-review";
import { DaysOffSheet } from "@/components/wrap/days-off-sheet";
import { DayOffBanner, EveningRitualCards } from "@/components/wrap/evening-cards";
import { WorkdayWrap } from "@/components/wrap/workday-wrap";
import { artOf } from "@/lib/art";
import {
  openAskHelm,
  openCapture,
  useAreas,
  useCheckins,
  useCurrentFocuses,
  useDaysOff,
  useDeckCards,
  useGoals,
  useItems,
  useLifePlanDocs,
  useNotebooks,
  useNotes,
  useProjects,
} from "@/lib/data";
import { today } from "@/lib/dates";
import { detectHolidayEvent, isDayOff } from "@/lib/days-off";
import { useCalendarHides } from "@/lib/calendar-choices";
import { visibleEvents } from "@/lib/calendar-hides";
import { fetchCalendarEvents, type CalendarEvent } from "@/lib/integrations";
import { countLine, headline, todayPlan, todaysEvents } from "@/lib/today";
import { buildTodayStories } from "@/lib/today-stories";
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
  const { hides } = useCalendarHides();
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
  }, [day, hides]); // Un-hiding brings an event back from Google, so read again.
  return useMemo(() => ({ ...state, events: state.events && visibleEvents(state.events, hides), rawEvents: visibleEvents(state.rawEvents, hides) }), [state, hides]);
}

/** The page is built ahead of time, so the date and picture wait for the browser: the build's day isn't his today. */
export default function TodayPage() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <Today /> : <div className="min-h-dvh" aria-busy="true" />;
}

function Today() {
  const t = today();
  const art = artOf(t);
  const [morning, setMorning] = useState(false);
  const [wrapOpen, setWrapOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [daysOffOpen, setDaysOffOpen] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [openDeckId, setOpenDeckId] = useState<string | null>(null);
  const [openItem, setOpenItem] = useState<Item | null>(null);

  const { items, loading } = useItems();
  const { areas } = useAreas();
  const { checkins, loading: checkinLoading } = useCheckins(t);
  const { daysOff } = useDaysOff();
  const { docs } = useLifePlanDocs();
  const { cards: deckCards } = useDeckCards();
  const { notebooks } = useNotebooks();
  const { notes } = useNotes();
  const { projects } = useProjects();
  const { focuses } = useCurrentFocuses();
  const { goals } = useGoals();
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

  const resolutionsDoc = useMemo(() => docs.find((d) => d.slug === "resolutions") ?? null, [docs]);
  const { decks, highlight } = useMemo(
    () =>
      buildTodayStories({
        day: t,
        focus,
        heroLine,
        artName: art.name,
        resolutionsDoc,
        deckCards,
        notebooks,
        notes,
        projects,
        areas,
        focuses,
        goals,
      }),
    [t, focus, heroLine, art.name, resolutionsDoc, deckCards, notebooks, notes, projects, areas, focuses, goals],
  );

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
    <div className="mx-auto grid max-w-3xl gap-3.5 [grid-template-areas:'head'_'feed'] md:max-w-none md:grid-cols-[minmax(0,1fr)_340px] md:gap-5 md:[grid-template-areas:'head_chat'_'feed_chat'] xl:-my-8 xl:-mr-8 xl:grid-cols-[minmax(0,1fr)_377px] xl:gap-x-8">
      <header className="sticky top-0 z-30 -mx-4 -mt-4 flex items-center gap-2 bg-bg/95 px-3 pb-1.5 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur [grid-area:head] md:static md:m-0 md:bg-transparent md:p-0 md:backdrop-blur-none xl:pt-8">
        <MenuButton />
        <div className="flex min-w-0 flex-1 flex-col md:flex-col-reverse">
          <h1 className="text-[21px] font-bold leading-6 tracking-[-0.02em] text-navy md:text-[32px] md:leading-9">Today</h1>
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
      </header>

      <div className="min-w-0 space-y-3.5 pb-4 [grid-area:feed] xl:pb-8">
        {holidayEvent && <DayOffBanner day={t} eventTitle={holidayEvent.title} />}

        {/* Quick composer strip */}
        <div className="flex items-center gap-2 rounded-full border border-line bg-white p-1.5 shadow-[0_1px_2px_rgba(16,35,55,0.03)]">
          <button
            type="button"
            onClick={() => openCapture("text")}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full py-1 pl-1 pr-2 text-left transition hover:bg-bg/70"
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-white">
              <HelmCompass className="size-4" />
            </span>
            <span className="truncate text-[13.5px] text-muted">What&apos;s on your mind today?</span>
          </button>
          <button
            type="button"
            onClick={() => openAskHelm()}
            aria-label="Talk to Pilot"
            className="grid size-8 shrink-0 place-items-center rounded-full text-primary hover:bg-primary-soft"
          >
            <Mic className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Portrait Story Cards: Today's Focus, Resolutions by section, Bible Study, Personal Dev & Projects */}
        <StoriesStrip
          day={t}
          decks={decks}
          onOpenTodayStory={() => setStoryOpen(true)}
          onOpenMorning={() => setMorning(true)}
          externalOpenDeckId={openDeckId}
          onClearExternalOpen={() => setOpenDeckId(null)}
        />

        {/* Feed Card 1: Today's Tasks */}
        {ready ? (
          <PlanCard day={t} {...plan} counts={counts} onOpen={setOpenItem} />
        ) : (
          <div className="min-h-60 rounded-[18px] border border-line bg-white" aria-busy="true" />
        )}

        {/* Feed Card 2: Newest Bible Study or Personal Development Highlight (shown only when present) */}
        {highlight && (
          <HighlightFeedCard highlight={highlight} onOpenStory={(id) => setOpenDeckId(id)} />
        )}

        {/* Feed Card 3: Daily Disciplines */}
        <div className="empty:hidden">
          <DisciplinesRow />
        </div>

        {/* Feed Card 4: Today's Calendar */}
        <CalendarFeedCard events={calendar.events} connected={calendar.connected} />

        {/* Evening Rituals (Workday Wrap / Daily Review) */}
        <EveningRitualCards
          dayOff={dayOff}
          checkin={todayCheckin}
          onOpenWrap={() => setWrapOpen(true)}
          onOpenReview={() => setReviewOpen(true)}
        />

        {/* Discreet daily museum artwork credit */}
        <div className="flex justify-center pt-1">
          <ArtCredit art={art} tone="muted" />
        </div>
      </div>

      <aside data-ask-docked aria-label="Ask Helm" className="hidden min-w-0 flex-col [grid-area:chat] md:flex md:h-[min(680px,calc(100dvh-4rem))] md:rounded-[18px] md:border md:border-line md:bg-white xl:sticky xl:top-0 xl:h-dvh xl:rounded-none xl:border-y-0 xl:border-r-0">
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
