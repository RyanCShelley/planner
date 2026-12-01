"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BlockSheet } from "@/components/block-sheet";
import { db, mutate, openAskHelm, useAreas, useBlocks, useItems } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { fetchCalendarEvents, type CalendarEvent } from "@/lib/integrations";
import { atTime, describe, moveTask, taskDragProps, taskDropHandlers } from "@/lib/task-moves";
import { useFinePointer } from "@/lib/use-media-query";
import { initialWheel, touchStep, wheelStep } from "@/lib/day-swipe";
import type { Block, Item, Part } from "@/lib/types";

const HOUR_PX = 64; // Exact scale: 64px per hour => 1536px for 24h
const TOTAL_PX = 24 * HOUR_PX;

const PARTS: { id: Part; label: string }[] = [
  { id: "morning", label: "Morning" },
  { id: "afternoon", label: "Afternoon" },
  { id: "evening", label: "Evening" },
];

type PositionedItem =
  | { kind: "gcal"; id: string; title: string; startMin: number; endMin: number; event: CalendarEvent }
  | { kind: "block"; id: string; title: string; startMin: number; endMin: number; block: Block }
  | { kind: "task"; id: string; title: string; startMin: number; endMin: number; item: Item };

type LaidOutItem = PositionedItem & { col: number; totalCols: number };

function fmtHour(h: number) {
  if (h === 0) return "12 AM";
  if (h < 12) return `${h} AM`;
  if (h === 12) return "12 PM";
  return `${h - 12} PM`;
}

function fmtMinutes(min: number) {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(min)));
  const h24 = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  const suffix = h24 < 12 ? "am" : "pm";
  const h12 = h24 % 12 || 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}:${String(m).padStart(2, "0")}${suffix}`;
}

function fmtRange(startMin: number, endMin: number) {
  return `${fmtMinutes(startMin)} – ${fmtMinutes(endMin)}`;
}

function fmtShortDay(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short" });
}

function fmtMonthYear(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function fmtFullDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function isoWeek(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + 4 - (dt.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  return Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function fmtTotalMin(items: Item[]) {
  const mins = items.reduce((sum, i) => sum + (i.est_min ?? 30), 0);
  if (mins === 0) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

function minToHHMM(min: number) {
  const clamped = Math.max(0, Math.min(23 * 60 + 45, min));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function hhmmToMin(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function partFromMin(min: number): Part {
  if (min < 12 * 60) return "morning";
  if (min < 17 * 60) return "afternoon";
  return "evening";
}

function localDateKey(dt: Date) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function gcalEventBounds(ev: CalendarEvent, dayIso: string): { startMin: number; endMin: number } | null {
  if (ev.all_day || !ev.start) return null;
  const startDt = new Date(ev.start);
  const endDt = ev.end ? new Date(ev.end) : new Date(startDt.getTime() + 30 * 60000);
  if (Number.isNaN(startDt.getTime())) return null;

  const [y, m, d] = dayIso.split("-").map(Number);
  const dayStart = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  const dayEnd = dayStart + 24 * 60 * 60 * 1000;

  if (endDt.getTime() <= dayStart || startDt.getTime() >= dayEnd) return null;

  const clampedStart = Math.max(dayStart, startDt.getTime());
  const clampedEnd = Math.min(dayEnd, Math.max(clampedStart + 15 * 60000, endDt.getTime()));
  return {
    startMin: (clampedStart - dayStart) / 60000,
    endMin: (clampedEnd - dayStart) / 60000,
  };
}

/** Google-Calendar-style overlap layout so simultaneous events sit side-by-side cleanly. */
function layoutDayItems(items: PositionedItem[]): LaidOutItem[] {
  if (!items.length) return [];
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const result: LaidOutItem[] = [];

  let cluster: PositionedItem[] = [];
  let clusterEnd = -1;

  function flushCluster() {
    if (!cluster.length) return;
    const colEnds: number[] = [];
    const placed: { item: PositionedItem; col: number }[] = [];
    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[col] = item.endMin;
      }
      placed.push({ item, col });
    }
    const totalCols = colEnds.length;
    for (const p of placed) {
      result.push({ ...p.item, col: p.col, totalCols });
    }
    cluster = [];
    clusterEnd = -1;
  }

  for (const item of sorted) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flushCluster();
    }
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.endMin);
  }
  flushCluster();
  return result;
}


export { useMediaQuery } from "@/lib/use-media-query";

/**
 * The 1/3/5-day calendar (Google events, Focus Slots, timed tasks) shown beside Today and, on a Mac, beside Inbox.
 * `className` sets its visibility and height for the page it sits in.
 */
export function DayCalendar({ className, onOpenItem, anchor }: {
  className: string;
  onOpenItem: (item: Item) => void;
  /** The day the calendar should start on; it follows when this changes (Today's day switcher). */
  anchor?: string;
}) {
  const t = today();
  const [startDate, setStartDate] = useState(anchor ?? t);
  useEffect(() => {
    if (anchor) setStartDate(anchor);
  }, [anchor]);
  const [daySpan, setDaySpan] = useState<1 | 3 | 5>(3);
  const [calMode, setCalMode] = useState<"agenda" | "24h" | "slots">("24h");
  const [openBlock, setOpenBlock] = useState<Block | null>(null);
  const [openGcal, setOpenGcal] = useState<{ event: CalendarEvent; dayIso: string; startMin: number; endMin: number } | null>(null);
  const [gcalEvents, setGcalEvents] = useState<CalendarEvent[]>([]);
  const [slotDraft, setSlotDraft] = useState<{ date: string; startTime: string } | null>(null);
  const [slotTitle, setSlotTitle] = useState("Focus Slot");
  const [slotLen, setSlotLen] = useState(60);
  const [slotAreaId, setSlotAreaId] = useState("");
  const [slotTaskIds, setSlotTaskIds] = useState<Set<string>>(new Set());
  const [nowMin, setNowMin] = useState<number>(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });
  const calScrollRef = useRef<HTMLDivElement>(null);
  // Sideways trackpad swipe, Shift + wheel, or a finger swipe moves the days (several for a long swipe), like the ‹ › arrows.
  const calRef = useRef<HTMLElement>(null);
  const stepDay = (n: number) => {
    if (!n) return;
    const dir = Math.sign(n);
    setStartDate((s) => addDays(s, n));
    // A short slide in the swipe's direction, so the change reads as movement (skipped under reduced motion).
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    calRef.current?.querySelectorAll<HTMLElement>("[data-cal-slide]").forEach((el) =>
      el.animate([{ transform: `translateX(${dir * 28}px)`, opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 180, easing: "ease-out" }),
    );
  };
  useEffect(() => {
    const el = calRef.current;
    if (!el) return;
    let wheel = initialWheel;
    let touch: { x: number; y: number; at: number } | null = null;
    // One day column's width: sliding that far moves a day.
    const dayPx = () => {
      const col = el.querySelector<HTMLElement>("[data-day]");
      return col ? col.offsetWidth : el.offsetWidth;
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // pinch-zoom
      const r = wheelStep(wheel, { deltaX: e.deltaX, deltaY: e.deltaY, shiftKey: e.shiftKey, at: e.timeStamp }, dayPx());
      wheel = r.state;
      if (!r.horizontal) return;
      e.preventDefault(); // keep the browser from swiping back a page
      if (r.step) stepDay(r.step);
    };
    const onTouchStart = (e: TouchEvent) => {
      touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, at: e.timeStamp } : null;
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (!touch) return;
      const p = e.changedTouches[0];
      const step = touchStep(p.clientX - touch.x, p.clientY - touch.y, dayPx(), e.timeStamp - touch.at);
      touch = null;
      if (step) stepDay(step);
    };
    const onTouchCancel = () => {
      touch = null;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchCancel);
    };
  }, []);
  // Mac: tasks dragged over the grid show where they would land.
  const fine = useFinePointer();
  const [dropHint, setDropHint] = useState<{ date: string; min: number } | null>(null);

  useEffect(() => {
    if (window.innerWidth < 768) {
      setDaySpan(1);
      setCalMode("agenda");
    }
  }, []);

  const days = useMemo(
    () => Array.from({ length: daySpan }, (_, i) => addDays(startDate, i)),
    [startDate, daySpan],
  );
  const { areas } = useAreas();
  const { items } = useItems();
  const { blocks } = useBlocks(days[0], days[days.length - 1]);
  const todayItems = useMemo(() => items.filter((i) => !i.done_at && i.due_date === t), [items, t]);

  useEffect(() => {
    fetchCalendarEvents(days[0], addDays(days[days.length - 1], 1))
      .then((res) => setGcalEvents(res.events))
      .catch(() => {});
  }, [days]);

  useEffect(() => {
    const id = setInterval(() => {
      const d = new Date();
      setNowMin(d.getHours() * 60 + d.getMinutes());
    }, 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (calMode === "24h" && calScrollRef.current) {
      calScrollRef.current.scrollTop = 6 * HOUR_PX;
    }
  }, [calMode]);

  const allDayByDay = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    for (const d of days) {
      map[d] = gcalEvents.filter((e) => e.all_day && e.start?.startsWith(d));
    }
    return map;
  }, [days, gcalEvents]);

  const hasAnyAllDay = days.some((d) => (allDayByDay[d]?.length ?? 0) > 0);

  const laidOutByDay = useMemo(() => {
    const map: Record<string, LaidOutItem[]> = {};
    for (const d of days) {
      const list: PositionedItem[] = [];
      for (const ev of gcalEvents) {
        const bounds = gcalEventBounds(ev, d);
        if (bounds) {
          list.push({ kind: "gcal", id: `gcal-${ev.id}-${d}`, title: ev.title, ...bounds, event: ev });
        }
      }
      for (const b of blocks) {
        if (b.date !== d || !b.start_time) continue;
        const startMin = hhmmToMin(b.start_time.slice(0, 5));
        const endMin = Math.min(24 * 60, startMin + Math.max(15, b.length_min || 60));
        list.push({ kind: "block", id: b.id, title: b.name, startMin, endMin, block: b });
      }
      // Timed tasks (not batched into a slot) sit on the grid too, so a dropped task stays where it landed.
      for (const item of items) {
        if (item.done_at || item.block_id || item.due_date !== d || !item.due_time) continue;
        const startMin = hhmmToMin(item.due_time.slice(0, 5));
        const endMin = Math.min(24 * 60, startMin + Math.max(15, item.est_min ?? 30));
        list.push({ kind: "task", id: `task-${item.id}`, title: item.title, startMin, endMin, item });
      }
      map[d] = layoutDayItems(list);
    }
    return map;
  }, [days, gcalEvents, blocks, items]);

  /** Minute of the day under the pointer in a 24-hour column, snapped to 15 minutes. */
  function minuteAt(e: React.DragEvent | React.MouseEvent) {
    const rect = e.currentTarget.getBoundingClientRect();
    const raw = ((e.clientY - rect.top) / HOUR_PX) * 60;
    return Math.max(0, Math.min(23 * 60 + 45, Math.floor(raw / 15) * 15));
  }

  const dropOnBlock = (block: Block) => taskDropHandlers({
    drop: (item) => void moveTask(item, { block_id: block.id, due_date: block.date, due_time: null }, `Added to ${block.name}`),
  });

  function openSlotPopover(date: string, startMin: number, presetTitle = "Focus Slot", presetLen = 60) {
    setSlotDraft({ date, startTime: minToHHMM(startMin) });
    setSlotTitle(presetTitle);
    setSlotLen(presetLen);
    setSlotAreaId("");
    setSlotTaskIds(new Set());
  }

  async function saveSlot(e: React.FormEvent) {
    e.preventDefault();
    if (!slotDraft) return;
    const startMin = hhmmToMin(slotDraft.startTime);
    const { data } = await db()
      .from("blocks")
      .insert({
        date: slotDraft.date,
        name: slotTitle.trim() || "Focus Slot",
        part_of_day: partFromMin(startMin),
        length_min: slotLen,
        start_time: `${slotDraft.startTime}:00`,
        area_id: slotAreaId || null,
      })
      .select("id")
      .single();
    if (data && slotTaskIds.size > 0) {
      await mutate(db().from("items").update({ block_id: data.id, due_date: slotDraft.date }).in("id", [...slotTaskIds]));
    } else {
      await mutate(Promise.resolve({ error: null }));
    }
    setSlotDraft(null);
  }

  function handleDayColumnClick(e: React.MouseEvent<HTMLDivElement>, date: string) {
    openSlotPopover(date, minuteAt(e));
  }

  return (
    <>
      {/* Right Pane: Exact-Scale Sticky Scrollable 1/3/5-Day Calendar */}
      <section
        ref={calRef}
        aria-label="Calendar"
        className={`${
          className
        } flex-col overflow-hidden overscroll-x-none bg-white`}
      >
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3 md:min-h-[72px] md:px-5">
          <div className="flex items-center gap-1.5 md:gap-2">
            <h2 className="text-[18px] font-semibold text-[var(--navy)] md:text-[20px]">{fmtMonthYear(days[0])}</h2>
            <span className="rounded-md bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--muted)]">
              W{isoWeek(days[0])}
            </span>
            <button
              onClick={() => stepDay(-1)}
              aria-label="Previous day"
              title="Back 1 day (or swipe right)"
              className="grid size-11 place-items-center rounded-md text-lg text-[var(--navy)] hover:bg-[var(--primary-soft)] md:size-auto md:px-1.5 md:py-0.5"
            >
              ‹
            </button>
            <button
              onClick={() => setStartDate(t)}
              aria-label="Jump to today"
              className="min-h-11 rounded-md bg-[var(--surface-muted)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--navy)] md:min-h-0"
            >
              Today
            </button>
            <button
              onClick={() => stepDay(1)}
              aria-label="Next day"
              title="Forward 1 day (or swipe left)"
              className="grid size-11 place-items-center rounded-md text-lg text-[var(--navy)] hover:bg-[var(--primary-soft)] md:size-auto md:px-1.5 md:py-0.5"
            >
              ›
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
            {/* 1/3/5 Day Switcher (Desktop/Tablet; mobile defaults cleanly to 1 Day) */}
            <div className="hidden rounded-[10px] bg-[var(--surface-muted)] p-1 md:inline-flex">
              {([1, 3, 5] as const).map((n) => (
                <button
                  key={n}
                  onClick={() => setDaySpan(n)}
                  className={`whitespace-nowrap rounded-[var(--radius-control)] px-2.5 py-1 text-xs font-medium transition ${
                    daySpan === n ? "bg-white text-[var(--navy)] shadow-xs" : "text-[var(--muted)]"
                  }`}
                >
                  {n} {n === 1 ? "Day" : "Days"}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-[10px] bg-[var(--surface-muted)] p-1">
              <button type="button" onClick={() => setCalMode("agenda")} aria-pressed={calMode === "agenda"}
                className="min-h-11 rounded-[var(--radius-control)] px-3 text-xs font-medium aria-pressed:bg-white aria-pressed:text-text md:min-h-8">
                Agenda
              </button>
              <button
                onClick={() => setCalMode("24h")}
                aria-pressed={calMode === "24h"}
                className={`min-h-11 md:min-h-8 whitespace-nowrap rounded-[var(--radius-control)] px-2.5 py-1 text-xs font-medium transition md:px-3 ${
                  calMode === "24h" ? "bg-white text-[var(--navy)] shadow-xs" : "text-[var(--muted)]"
                }`}
              >
                24 Hour
              </button>
              <button
                onClick={() => setCalMode("slots")}
                aria-pressed={calMode === "slots"}
                className={`min-h-11 md:min-h-8 whitespace-nowrap rounded-[var(--radius-control)] px-2.5 py-1 text-xs font-medium transition md:px-3 ${
                  calMode === "slots" ? "bg-white text-[var(--navy)] shadow-xs" : "text-[var(--muted)]"
                }`}
              >
                <span className="md:hidden">Slots</span>
                <span className="hidden md:inline">Morning / Midday / Evening</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => openSlotPopover(days[0], 9 * 60)}
              className="min-h-11 whitespace-nowrap rounded-[var(--radius-control)] border border-[var(--line)] bg-white px-3 py-1 text-xs font-semibold text-[var(--navy)] hover:bg-[var(--surface-muted)] md:min-h-9"
            >
              + New Slot
            </button>
          </div>
        </header>

        {/* Pinned Day Column Headers */}
        {calMode !== "agenda" && (
          <div
            data-cal-slide
            className="grid shrink-0 border-b border-[var(--line)] bg-white px-2.5 text-center text-[13px]"
            style={{
              gridTemplateColumns: `${calMode === "24h" ? "58px" : "78px"} repeat(${daySpan}, minmax(0, 1fr))`,
            }}
          >
            <div className="py-3 text-xs text-[var(--muted)]">EST</div>
            {days.map((d) => {
              const isToday = d === t;
              return (
                <div key={d} className={`py-3 ${isToday ? "font-semibold text-[var(--navy)]" : "text-[var(--muted)]"}`}>
                  {fmtShortDay(d)}
                  <span
                    className={`ml-1.5 inline-block rounded-lg px-2 py-0.5 text-xs ${
                      isToday ? "bg-[var(--navy)] text-white" : ""
                    }`}
                  >
                    {Number(d.slice(8))}
                  </span>
                </div>
              );
            })}
          </div>

        )}
        {/* All-Day Events Strip (when present) */}
        {calMode === "24h" && hasAnyAllDay && (
          <div
            className="grid shrink-0 border-b border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs"
            style={{ gridTemplateColumns: `58px repeat(${daySpan}, minmax(0, 1fr))` }}
          >
            <div className="pr-2 text-right text-[10px] font-medium text-[var(--muted)]">All day</div>
            {days.map((d) => (
              <div key={d} className="space-y-1 border-l border-[var(--line)] px-1">
                {(allDayByDay[d] ?? []).map((e) => (
                  <div
                    key={e.id}
                    className="truncate rounded bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--navy)]"
                  >
                    {e.title}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Exact-to-the-Minute 24-Hour Timeline */}
        {calMode === "agenda" ? (
          <div data-cal-slide className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
            {days.map((day) => {
              const entries = [
                ...(allDayByDay[day] ?? []).map((event) => ({
                  key: `all-${event.id}`, title: event.title, minute: -1, type: "All day",
                  open: () => setOpenGcal({ event, dayIso: day, startMin: 0, endMin: 1440 }),
                })),
                ...(laidOutByDay[day] ?? []).flatMap((entry) => entry.kind === "task" ? [] : [{
                  key: entry.id, title: entry.title, minute: entry.startMin,
                  type: entry.kind === "gcal" ? "Calendar" : "Focus Slot",
                  open: () => entry.kind === "gcal"
                    ? setOpenGcal({ event: entry.event, dayIso: day, startMin: entry.startMin, endMin: entry.endMin })
                    : setOpenBlock(entry.block),
                }]),
                ...items.filter((item) => item.due_date === day && item.due_time).map((item) => ({
                  key: item.id, title: item.title, minute: hhmmToMin(item.due_time!.slice(0, 5)), type: "Task",
                  open: () => onOpenItem(item),
                })),
              ].sort((a, b) => a.minute - b.minute);

              return (
                <section key={day} className="space-y-2">
                  <h3 className="text-sm font-semibold">{fmtFullDate(day)}</h3>
                  {entries.length ? (
                    <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                      {entries.map((entry) => (
                        <li key={entry.key}>
                          <button type="button" onClick={entry.open} className="flex min-h-11 w-full gap-3 px-3 py-2 text-left text-sm">
                            <span className="w-20 shrink-0 text-muted">{entry.minute < 0 ? "All day" : fmtMinutes(entry.minute)}</span>
                            <span className="min-w-0 break-words">{entry.title}<span className="block text-xs text-muted">{entry.type}</span></span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-sm text-muted">No timed items.</p>}
                </section>
              );
            })}
          </div>
        ) : calMode === "24h" ? (
          <div ref={calScrollRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5">
            <div
              data-cal-slide
              className="relative grid"
              style={{
                height: `${TOTAL_PX}px`,
                gridTemplateColumns: `58px repeat(${daySpan}, minmax(0, 1fr))`,
              }}
            >
              {/* Left Time Gutter */}
              <div className="relative select-none">
                {Array.from({ length: 24 }, (_, h) => (
                  <div
                    key={h}
                    className="absolute right-2 text-right text-[11px] text-[var(--muted)]"
                    style={{ top: `${h * HOUR_PX - 7}px` }}
                  >
                    {h === 0 ? "" : fmtHour(h)}
                  </div>
                ))}
              </div>

              {/* Day Columns */}
              {days.map((d) => {
                const positioned = laidOutByDay[d] ?? [];
                const isToday = d === localDateKey(new Date());
                return (
                  <div
                    key={d}
                    data-day={d}
                    onClick={(e) => handleDayColumnClick(e, d)}
                    {...taskDropHandlers({
                      over: (e) => {
                        const min = minuteAt(e);
                        if (dropHint?.date !== d || dropHint.min !== min) setDropHint({ date: d, min });
                      },
                      leave: () => setDropHint(null),
                      drop: (item, e) => {
                        setDropHint(null);
                        const patch = atTime(d, minToHHMM(minuteAt(e)));
                        void moveTask(item, patch, `Scheduled for ${describe(patch)}`);
                      },
                    })}
                    className="relative cursor-pointer border-l border-[var(--line)]"
                    style={{ height: `${TOTAL_PX}px` }}
                  >
                    {dropHint?.date === d && (
                      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-30 rounded-lg border-2 border-dashed border-[var(--primary)] bg-[var(--primary-soft)]/80 px-2 py-0.5 text-[11px] font-semibold text-[var(--primary)]"
                        style={{ top: `${(dropHint.min / 60) * HOUR_PX}px`, height: `${HOUR_PX / 2}px` }}>
                        {fmtMinutes(dropHint.min)}
                      </div>
                    )}
                    {/* Hourly + Half-hour Hairlines */}
                    {Array.from({ length: 24 }, (_, h) => (
                      <div
                        key={h}
                        className="pointer-events-none absolute inset-x-0 border-t border-[var(--line)]"
                        style={{ top: `${h * HOUR_PX}px`, height: `${HOUR_PX}px` }}
                      >
                        <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-[var(--surface-muted)]" />
                      </div>
                    ))}

                    {/* Current Time Indicator */}
                    {isToday && (
                      <div
                        className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                        style={{ top: `${(nowMin / 60) * HOUR_PX}px` }}
                      >
                        <span className="-ml-1 size-2 rounded-full bg-[var(--danger)]" />
                        <div className="h-[1.5px] flex-1 bg-[var(--danger)]" />
                      </div>
                    )}

                    {/* Exact-Duration Events & Helm Slots */}
                    {positioned.map((item) => {
                      const topPx = (item.startMin / 60) * HOUR_PX;
                      const rawHeight = ((item.endMin - item.startMin) / 60) * HOUR_PX - 2;
                      const heightPx = Math.max(22, rawHeight);
                      const widthPct = 100 / item.totalCols;
                      const leftPct = item.col * widthPct;
                      const compact = heightPx < 36;
                      const range = fmtRange(item.startMin, item.endMin);

                      if (item.kind === "task") {
                        const task = item.item;
                        const area = areas.find((a) => a.id === task.area_id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-task-chip={task.id}
                            {...taskDragProps(task, fine)}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              onOpenItem(task);
                            }}
                            style={{
                              top: `${topPx}px`,
                              height: `${heightPx}px`,
                              left: `calc(${leftPct}% + 2px)`,
                              width: `calc(${widthPct}% - 4px)`,
                              borderLeftColor: area ? `var(--area-${area.color})` : "var(--muted)",
                            }}
                            className="absolute z-10 overflow-hidden rounded-lg border border-[var(--line)] border-l-4 bg-white px-2 py-1 text-left text-[var(--navy)] shadow-2xs transition hover:z-30 hover:shadow-sm"
                          >
                            <div className="truncate text-[11.5px] font-semibold leading-tight">
                              {task.title}{" "}
                              <span className="font-normal text-[var(--muted)]">{fmtMinutes(item.startMin)}</span>
                            </div>
                          </button>
                        );
                      }

                      if (item.kind === "gcal") {
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setOpenGcal({
                                event: item.event,
                                dayIso: d,
                                startMin: item.startMin,
                                endMin: item.endMin,
                              });
                            }}
                            style={{
                              top: `${topPx}px`,
                              height: `${heightPx}px`,
                              left: `calc(${leftPct}% + 2px)`,
                              width: `calc(${widthPct}% - 4px)`,
                              borderLeftColor: item.event.color || "var(--sun-strong)",
                            }}
                            className="absolute z-10 overflow-hidden rounded-lg border border-[var(--primary-soft)] border-l-4 bg-[var(--primary-soft)]/95 px-2 py-1 text-left text-[var(--navy)] shadow-2xs transition hover:z-30 hover:bg-[var(--primary-soft)]"
                          >
                            {compact ? (
                              <div className="truncate text-[11px] font-semibold leading-tight">
                                {item.title} <span className="font-normal text-[var(--muted)]">{fmtMinutes(item.startMin)}</span>
                              </div>
                            ) : (
                              <>
                                <div className="truncate text-[12px] font-semibold leading-tight">{item.title}</div>
                                <div className="truncate text-[10.5px] text-[var(--muted)]">{range}</div>
                              </>
                            )}
                          </button>
                        );
                      }

                      const taskCount = items.filter((i) => !i.done_at && i.block_id === item.block.id).length;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-block={item.block.id}
                          {...dropOnBlock(item.block)}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setOpenBlock(item.block);
                          }}
                          style={{
                            top: `${topPx}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                          }}
                          className="absolute z-10 overflow-hidden rounded-lg border border-[var(--primary-soft)] border-l-4 border-l-[var(--primary)] bg-[var(--primary-soft)]/95 px-2 py-1 text-left text-[var(--navy)] shadow-2xs transition hover:z-30 hover:bg-[var(--primary-soft)]"
                        >
                          {compact ? (
                            <div className="truncate text-[11px] font-semibold leading-tight">
                              {item.title} <span className="font-normal text-[var(--muted)]">{fmtMinutes(item.startMin)}</span>
                            </div>
                          ) : (
                            <>
                              <div className="truncate text-[12px] font-semibold leading-tight">{item.title}</div>
                              <div className="truncate text-[10.5px] text-[var(--muted)]">
                                {range}
                                {taskCount > 0 ? ` · ${taskCount} task${taskCount === 1 ? "" : "s"}` : ""}
                              </div>
                            </>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Morning / Midday / Evening Slots Grid */
          <div data-cal-slide className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5">
            {PARTS.map((p) => (
              <div
                key={p.id}
                className="grid min-h-[160px] border-b border-[var(--line)]"
                style={{ gridTemplateColumns: `78px repeat(${daySpan}, minmax(0, 1fr))` }}
              >
                <div className="bg-[var(--surface)] px-2.5 py-4 text-right text-xs font-semibold text-[var(--muted)]">
                  {p.label === "Afternoon" ? "Midday" : p.label}
                </div>
                {days.map((d) => {
                  const slotBlocks = blocks.filter((b) => b.date === d && b.part_of_day === p.id);
                  const slotEvents = (laidOutByDay[d] ?? []).filter(
                    (it) => it.kind === "gcal" && partFromMin(it.startMin) === p.id,
                  );
                  const defaultMin = p.id === "morning" ? 9 * 60 : p.id === "afternoon" ? 13 * 60 : 18 * 60;
                  return (
                    <div
                      key={d}
                      onClick={() => openSlotPopover(d, defaultMin)}
                      {...taskDropHandlers({
                        drop: (item) => {
                          const patch = atTime(d, minToHHMM(defaultMin));
                          void moveTask(item, patch, `Scheduled for ${describe(patch)}`);
                        },
                      })}
                      className="cursor-pointer space-y-2 border-l border-[var(--line)] p-2 hover:bg-[var(--surface)]"
                    >
                      {slotEvents.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            if (it.kind === "gcal") {
                              setOpenGcal({ event: it.event, dayIso: d, startMin: it.startMin, endMin: it.endMin });
                            }
                          }}
                          className="w-full rounded-lg border-l-4 border-[var(--sun-strong)] bg-[var(--primary-soft)] px-2.5 py-2 text-left text-[var(--navy)]"
                        >
                          <div className="truncate text-[13px] font-semibold">{it.title}</div>
                          <div className="text-[11px] text-[var(--muted)]">{fmtRange(it.startMin, it.endMin)}</div>
                        </button>
                      ))}
                      {slotBlocks.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          {...dropOnBlock(b)}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setOpenBlock(b);
                          }}
                          className="w-full rounded-lg border-l-4 border-[var(--primary)] bg-[var(--primary-soft)] px-2.5 py-2 text-left text-[var(--navy)]"
                        >
                          <div className="truncate text-[13px] font-semibold">{b.name}</div>
                          <div className="text-[11px] text-[var(--muted)]">
                            {b.start_time
                              ? fmtRange(hhmmToMin(b.start_time.slice(0, 5)), hhmmToMin(b.start_time.slice(0, 5)) + b.length_min)
                              : `${b.length_min}m`}
                          </div>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Google Calendar Event Detail Popover (with + Manage as Helm Slot) */}
      {openGcal && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-[var(--navy)]/35 p-4"
          onClick={() => setOpenGcal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--primary-soft)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--navy)]">
                {openGcal.event.calendar_name || "Google Calendar"}
              </span>
              <button type="button" onClick={() => setOpenGcal(null)} className="text-xs text-[var(--muted)]">
                ✕
              </button>
            </div>
            <div className="space-y-2 p-4">
              <h3 className="text-base font-semibold text-[var(--navy)]">{openGcal.event.title}</h3>
              <p className="text-xs text-[var(--muted)]">
                {fmtFullDate(openGcal.dayIso)} · {fmtRange(openGcal.startMin, openGcal.endMin)} (
                {Math.round(openGcal.endMin - openGcal.startMin)}m)
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-[var(--line)] bg-[var(--surface)] px-4 py-3">
              <button
                type="button"
                onClick={() => setOpenGcal(null)}
                className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--text)]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const ev = openGcal;
                  setOpenGcal(null);
                  openSlotPopover(ev.dayIso, ev.startMin, ev.event.title, Math.max(15, Math.round(ev.endMin - ev.startMin)));
                }}
                className="rounded-lg bg-[var(--primary)] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--primary-hover)]"
              >
                + Manage as Helm Slot
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Click-to-Create Slot Popover */}
      {slotDraft && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-[var(--navy)]/35 p-4"
          onClick={() => setSlotDraft(null)}
        >
          <form
            onSubmit={saveSlot}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--surface-muted)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--navy)]">{fmtFullDate(slotDraft.date)} · New Slot</span>
              <button type="button" onClick={() => setSlotDraft(null)} className="text-xs text-[var(--muted)]">
                ✕
              </button>
            </div>
            <div className="space-y-3 p-4">
              <input
                value={slotTitle}
                onChange={(e) => setSlotTitle(e.target.value)}
                autoFocus
                placeholder="Slot name…"
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--navy)] outline-none focus:border-[var(--primary)] focus:bg-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] font-medium text-[var(--muted)]">
                  Start Time
                  <input
                    type="time"
                    step={900}
                    value={slotDraft.startTime}
                    onChange={(e) => setSlotDraft({ ...slotDraft, startTime: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--navy)] outline-none focus:border-[var(--primary)]"
                  />
                </label>
                <label className="text-[11px] font-medium text-[var(--muted)]">
                  Area
                  <select
                    value={slotAreaId}
                    onChange={(e) => setSlotAreaId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--navy)] outline-none focus:border-[var(--primary)]"
                  >
                    <option value="">General</option>
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[15, 30, 45, 60, 90, 120].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSlotLen(m)}
                    className={`flex-1 rounded-lg border py-1 text-xs font-medium ${
                      slotLen === m
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                        : "border-[var(--line)] text-[var(--muted)]"
                    }`}
                  >
                    {m >= 60 ? `${m / 60}h` : `${m}m`}
                  </button>
                ))}
              </div>
              {todayItems.length > 0 && (
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2">
                  <div className="px-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Batch Tasks Into Slot
                  </div>
                  {todayItems.slice(0, 8).map((item) => (
                    <label key={item.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-white">
                      <input
                        type="checkbox"
                        checked={slotTaskIds.has(item.id)}
                        onChange={() => {
                          const next = new Set(slotTaskIds);
                          if (next.has(item.id)) next.delete(item.id);
                          else next.add(item.id);
                          setSlotTaskIds(next);
                        }}
                        className="accent-[var(--primary)]"
                      />
                      <span className="truncate text-[var(--text)]">{item.title}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-[var(--line)] bg-[var(--surface-muted)] px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  const chosen = todayItems.filter((i) => slotTaskIds.has(i.id)).map((i) => i.title);
                  openAskHelm(
                    `Do these tasks fit realistically in a ${slotLen}-minute "${slotTitle}" block? ${chosen.join(", ") || "No tasks selected yet."}`,
                  );
                }}
                className="rounded-full border border-[var(--sun-strong)]/60 bg-[var(--primary-soft)] px-3 py-1 text-xs font-medium text-[var(--navy)]"
              >
                ✦ Ask Helm
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--primary)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--primary-hover)]"
              >
                Save Slot
              </button>
            </div>
          </form>
        </div>
      )}

      {openBlock && <BlockSheet block={openBlock} areas={areas} onClose={() => setOpenBlock(null)} />}
    </>
  );
}
