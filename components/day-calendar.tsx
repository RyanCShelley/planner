"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BlockSheet } from "@/components/block-sheet";
import { db, mutate, openAskHelm, showError, useAreas, useBlocks, useCalendarHides, useItems, useProjects } from "@/lib/data";
import { hideFor, visibleEvents } from "@/lib/calendar-visibility";
import { Eye, EyeOff } from "lucide-react";
import { addDays, today } from "@/lib/dates";
import { connectGoogleCalendar, deleteCalendarEvent, fetchCalendarEvents, moveCalendarEvent, syncSlot, type CalendarEvent } from "@/lib/integrations";
import { atTime, describe, moveTask, notify, taskDragProps, taskDropHandlers, touchHoldProps, useTouchTarget, type DropAt } from "@/lib/task-moves";
import { dragTimes, isDrag, type DragKind } from "@/lib/calendar-drag";
import { useFinePointer } from "@/lib/use-media-query";
import { initialWheel, touchStep, wheelStep } from "@/lib/day-swipe";
import type { Block, CalendarHide, Item, Part } from "@/lib/types";

const HOUR_PX = 64; // Exact scale: 64px per hour => 1536px for 24h
const TOTAL_PX = 24 * HOUR_PX;
const hideChip = "min-h-11 rounded-full border border-[var(--line)] bg-white px-3 text-xs font-medium text-[var(--navy)] hover:bg-[var(--surface-muted)] md:min-h-8";

const PARTS: { id: Part; label: string }[] = [
  { id: "morning", label: "Morning" },
  { id: "afternoon", label: "Afternoon" },
  { id: "evening", label: "Evening" },
];

type PositionedItem =
  | { kind: "gcal"; id: string; title: string; startMin: number; endMin: number; event: ShownEvent }
  | { kind: "block"; id: string; title: string; startMin: number; endMin: number; block: Block }
  | { kind: "task"; id: string; title: string; startMin: number; endMin: number; item: Item };

/** A Google event as drawn; `hidden` = drawn only because "Show hidden" is on. */
type ShownEvent = CalendarEvent & { hidden?: boolean };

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

/** 90 -> "1.5h", 0 -> "0h". */
export function fmtHours(min: number) {
  return `${Math.round((min / 60) * 10) / 10}h`;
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

/** A local wall-clock time on a day as an ISO instant (for redrawing a moved Google event right away). */
function isoAt(dayIso: string, min: number) {
  const [y, m, d] = dayIso.split("-").map(Number);
  return new Date(y, m - 1, d, 0, min).toISOString();
}

/** A Google event Helm may move: Ryan's own, timed, shown, and starting and ending on the same day. */
function canMoveEvent(ev: ShownEvent, dayIso: string) {
  if (!ev.can_edit || ev.hidden || ev.all_day || !ev.start || !ev.end) return false;
  const b = gcalEventBounds(ev, dayIso);
  return !!b && b.endMin - b.startMin === (new Date(ev.end).getTime() - new Date(ev.start).getTime()) / 60000;
}

/** What is being dragged on the 24-hour grid, where it started, and where it is now. */
type DragTarget = { type: "block"; block: Block } | { type: "gcal"; event: ShownEvent };
type GridDrag = {
  kind: DragKind;
  target: DragTarget;
  title: string;
  from: { day: string; startMin: number; endMin: number };
  to: { day: string; startMin: number; endMin: number };
  x0: number;
  y0: number;
  started: boolean;
};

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
export function DayCalendar({ className, onOpenItem, anchor, week = false }: {
  className: string;
  onOpenItem: (item: Item) => void;
  /** The day the calendar should start on; it follows when this changes (Today's day switcher). */
  anchor?: string;
  /**
   * Weekly planning (Review): offers a 7-day Week view and starts on it, opens on the time grid (also on
   * iPhone), and takes tasks dragged by a long press on touch screens.
   */
  week?: boolean;
}) {
  const t = today();
  const [startDate, setStartDate] = useState(anchor ?? t);
  useEffect(() => {
    if (anchor) setStartDate(anchor);
  }, [anchor]);
  const [daySpan, setDaySpan] = useState<1 | 3 | 5 | 7>(week ? 7 : 3);
  const [calMode, setCalMode] = useState<"agenda" | "24h" | "slots">("24h");
  const [openBlock, setOpenBlock] = useState<Block | null>(null);
  const [openGcal, setOpenGcal] = useState<{ event: ShownEvent; dayIso: string; startMin: number; endMin: number } | null>(null);
  const [gcalEvents, setGcalEvents] = useState<CalendarEvent[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  // Whether Helm may change Google events (the newer sign-in); null until the first load.
  const [canWrite, setCanWrite] = useState<boolean | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Mac: drag an event or slot to a new time, or pull its bottom edge to change its length.
  const [drag, setDrag] = useState<GridDrag | null>(null);
  const justDragged = useRef(false);
  // Pressed on an event or slot: releasing over empty grid must not start a new slot.
  const pressedOnItem = useRef(false);
  useEffect(() => setEditTimes(null), [openGcal]);
  // Start and end times typed in the event card (works on iPhone too).
  const [editTimes, setEditTimes] = useState<{ start: string; end: string } | null>(null);
  // sourceEventId: the Google event this slot takes over (Manage as Helm Slot).
  const [slotDraft, setSlotDraft] = useState<{ date: string; startTime: string; sourceEventId?: string } | null>(null);
  const [slotTitle, setSlotTitle] = useState("Focus Slot");
  const [slotLen, setSlotLen] = useState(60);
  const [slotAreaId, setSlotAreaId] = useState("");
  const [slotProjectId, setSlotProjectId] = useState("");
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
      if (document.body.dataset.taskDrag) return void (touch = null); // the finger carried a task, not a swipe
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
      if (!week) setCalMode("agenda"); // planning needs the time grid to drop on
    }
  }, [week]);

  const days = useMemo(
    () => Array.from({ length: daySpan }, (_, i) => addDays(startDate, i)),
    [startDate, daySpan],
  );
  const { areas } = useAreas();
  const { projects } = useProjects();
  const { items } = useItems();
  const { blocks } = useBlocks(days[0], days[days.length - 1]);
  const { hides, takenOver } = useCalendarHides();
  const shown = useMemo(() => visibleEvents(gcalEvents, hides, takenOver, showHidden), [gcalEvents, hides, takenOver, showHidden]);
  const todayItems = useMemo(() => items.filter((i) => !i.done_at && i.due_date === t), [items, t]);
  // Tasks the new-slot card offers to batch in: today's, or in weekly planning the unscheduled pile (the slot's area first).
  const batchItems = useMemo(() => {
    if (!week) return todayItems;
    const pile = items.filter((i) => !i.done_at && !i.due_date && !i.block_id && !i.someday && i.area_id);
    return slotAreaId ? [...pile.filter((i) => i.area_id === slotAreaId), ...pile.filter((i) => i.area_id !== slotAreaId)] : pile;
  }, [week, items, todayItems, slotAreaId]);
  const activeProjects = useMemo(() => projects.filter((p) => p.status !== "done"), [projects]);

  useEffect(() => {
    fetchCalendarEvents(days[0], addDays(days[days.length - 1], 1))
      .then((res) => {
        setGcalEvents(res.events);
        if (res.connected) setCanWrite(res.can_write ?? false);
      })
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
    const map: Record<string, ShownEvent[]> = {};
    for (const d of days) {
      map[d] = shown.events.filter((e) => e.all_day && e.start?.startsWith(d));
    }
    return map;
  }, [days, shown]);

  const hasAnyAllDay = days.some((d) => (allDayByDay[d]?.length ?? 0) > 0);

  const laidOutByDay = useMemo(() => {
    const map: Record<string, LaidOutItem[]> = {};
    for (const d of days) {
      const list: PositionedItem[] = [];
      for (const ev of shown.events) {
        if (drag?.started && drag.target.type === "gcal" && drag.target.event.id === ev.id) continue;
        const bounds = gcalEventBounds(ev, d);
        if (bounds) {
          list.push({ kind: "gcal", id: `gcal-${ev.id}-${d}`, title: ev.title, ...bounds, event: ev });
        }
      }
      for (const b of blocks) {
        if (b.date !== d || !b.start_time) continue;
        if (drag?.started && drag.target.type === "block" && drag.target.block.id === b.id) continue;
        const startMin = hhmmToMin(b.start_time.slice(0, 5));
        const endMin = Math.min(24 * 60, startMin + Math.max(15, b.length_min || 60));
        list.push({ kind: "block", id: b.id, title: b.name, startMin, endMin, block: b });
      }
      // Timed tasks (not batched into a slot) sit on the grid too, so a dropped task stays where it landed.
      // A stacked subtask rides on its main task's block, which is as long as the whole stack.
      for (const item of items) {
        if (item.done_at || item.block_id || item.due_date !== d || !item.due_time || item.parent_id) continue;
        const subMin = items.reduce((sum, s) => sum + (s.parent_id === item.id && !s.done_at ? (s.est_min ?? 0) : 0), 0);
        const startMin = hhmmToMin(item.due_time.slice(0, 5));
        const endMin = Math.min(24 * 60, startMin + Math.max(15, (item.est_min ?? 30) + subMin));
        list.push({ kind: "task", id: `task-${item.id}`, title: item.title, startMin, endMin, item });
      }
      // The item being dragged, drawn where it would land.
      if (drag?.started && drag.to.day === d) {
        const { startMin, endMin } = drag.to;
        list.push(drag.target.type === "block"
          ? { kind: "block", id: drag.target.block.id, title: drag.title, startMin, endMin, block: drag.target.block }
          : { kind: "gcal", id: `gcal-${drag.target.event.id}-${d}`, title: drag.title, startMin, endMin, event: drag.target.event });
      }
      map[d] = layoutDayItems(list);
    }
    return map;
  }, [days, shown, blocks, items, drag]);

  /** Minute of the day under the pointer in a 24-hour column, snapped to 15 minutes. */
  function minuteAt(e: React.DragEvent | React.MouseEvent) {
    const rect = e.currentTarget.getBoundingClientRect();
    const raw = ((e.clientY - rect.top) / HOUR_PX) * 60;
    return Math.max(0, Math.min(23 * 60 + 45, Math.floor(raw / 15) * 15));
  }

  /** Touch drop (Review): onto a slot adds the task to it; onto a day column schedules it at that time. */
  function touchSpot(at: DropAt) {
    const el = at.target instanceof Element ? at.target : null;
    const blockId = el?.closest<HTMLElement>("[data-block]")?.dataset.block;
    const block = blockId ? blocks.find((b) => b.id === blockId) : undefined;
    if (block) return { kind: "block", block } as const;
    const col = el?.closest<HTMLElement>("[data-day]");
    if (!col?.dataset.day || at.y === undefined) return null;
    const raw = ((at.y - col.getBoundingClientRect().top) / HOUR_PX) * 60;
    return { kind: "time", date: col.dataset.day, min: Math.max(0, Math.min(23 * 60 + 45, Math.floor(raw / 15) * 15)) } as const;
  }
  const touchDropRef = useTouchTarget(
    (item, at) => {
      setDropHint(null);
      const spot = touchSpot(at);
      if (!spot) return;
      if (spot.kind === "block") return void moveTask(item, { block_id: spot.block.id, due_date: spot.block.date, due_time: null }, `Added to ${spot.block.name}`);
      const patch = atTime(spot.date, minToHHMM(spot.min));
      void moveTask(item, patch, `Scheduled for ${describe(patch)}`);
    },
    {
      move: (at) => {
        const spot = touchSpot(at);
        setDropHint(spot?.kind === "time" ? { date: spot.date, min: spot.min } : null);
      },
      setOver: (over) => !over && setDropHint(null),
    },
  );

  const dropOnBlock = (block: Block) => taskDropHandlers({
    drop: (item) => void moveTask(item, { block_id: block.id, due_date: block.date, due_time: null }, `Added to ${block.name}`),
  });

  function openSlotPopover(date: string, startMin: number, presetTitle = "Focus Slot", presetLen = 60, sourceEventId?: string) {
    setSlotDraft({ date, startTime: minToHHMM(startMin), sourceEventId });
    setSlotTitle(presetTitle);
    setSlotLen(presetLen);
    setSlotAreaId("");
    setSlotProjectId("");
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
        project_id: slotProjectId || null,
        source_event_id: slotDraft.sourceEventId ?? null,
      })
      .select("id")
      .single();
    // A new slot goes on Google Calendar as busy (a take-over already has its Google event).
    if (data && !slotDraft.sourceEventId) void syncSlot(data.id);
    // Taking over a Google event under a new name renames it on Google too, so both say the same thing.
    const source = slotDraft.sourceEventId ? gcalEvents.find((ev) => ev.id === slotDraft.sourceEventId) : undefined;
    const name = slotTitle.trim() || "Focus Slot";
    if (data && source?.can_edit && canWrite && name !== source.title) {
      void moveCalendarEvent(source.id, slotDraft.date, slotDraft.startTime, slotLen, name);
    }
    if (data && slotTaskIds.size > 0) {
      await mutate(db().from("items").update({ block_id: data.id, due_date: slotDraft.date }).in("id", [...slotTaskIds]));
    } else {
      await mutate(Promise.resolve({ error: null }));
    }
    setSlotDraft(null);
  }

  /**
   * Put a slot or one of Ryan's Google events at new times. A slot that took over a Google event moves that
   * event too. Every change can be undone from the toast.
   */
  async function applyTimes(target: DragTarget, title: string, from: GridDrag["from"], to: GridDrag["from"]) {
    if (from.day === to.day && from.startMin === to.startMin && from.endMin === to.endMin) return;
    const message = `${title}: ${to.day === from.day ? "" : `${fmtShortDay(to.day)} `}${fmtRange(to.startMin, to.endMin)}`;
    const len = (t: GridDrag["from"]) => t.endMin - t.startMin;
    if (target.type === "block") {
      const b = target.block;
      const row = (t: GridDrag["from"]) => ({ date: t.day, start_time: `${minToHHMM(t.startMin)}:00`, length_min: len(t), part_of_day: partFromMin(t.startMin) });
      if (!(await mutate(db().from("blocks").update(row(to)).eq("id", b.id)))) return;
      const google = (t: GridDrag["from"]) =>
        b.source_event_id && void moveCalendarEvent(b.source_event_id, t.day, minToHHMM(t.startMin), len(t)).then((res) => {
          if (res === "needs_write") showError("The slot moved in Helm. To move its Google event too, open one of your events and choose Allow editing.");
        });
      google(to);
      if (!b.source_event_id) void syncSlot(b.id);
      notify({
        message,
        undo: () => {
          void mutate(db().from("blocks").update(row(from)).eq("id", b.id)).then(() => { if (!b.source_event_id) void syncSlot(b.id); });
          google(from);
        },
      });
      return;
    }
    const ev = target.event;
    const redraw = (t: GridDrag["from"]) =>
      setGcalEvents((list) => list.map((e) => (e.id === ev.id ? { ...e, start: isoAt(t.day, t.startMin), end: isoAt(t.day, t.endMin) } : e)));
    redraw(to);
    const res = await moveCalendarEvent(ev.id, to.day, minToHHMM(to.startMin), len(to));
    if (res !== "ok") {
      redraw(from);
      if (res === "needs_write") {
        setCanWrite(false);
        showError("To move Google events, open one of your own events and choose Allow editing.");
      }
      return;
    }
    notify({
      message,
      undo: () => {
        redraw(from);
        void moveCalendarEvent(ev.id, from.day, minToHHMM(from.startMin), len(from));
      },
    });
  }

  /** Mouse down on a slot or event (or its bottom edge): follow the pointer until it is released. */
  function startDrag(e: React.PointerEvent, kind: DragKind, target: DragTarget, title: string, day: string, startMin: number, endMin: number) {
    if (!fine || e.pointerType !== "mouse" || e.button !== 0) return;
    e.stopPropagation();
    const from = { day, startMin, endMin };
    let current: GridDrag = { kind, target, title, from, to: from, x0: e.clientX, y0: e.clientY, started: false };
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - current.x0;
      const dy = ev.clientY - current.y0;
      if (!current.started && !isDrag(dx, dy)) return;
      const times = dragTimes(kind, startMin, endMin, dy, HOUR_PX);
      // A move can also change the day: whichever day column is under the pointer.
      let toDay = day;
      if (kind === "move") {
        const col = document.elementsFromPoint(ev.clientX, ev.clientY).find((el) => el instanceof HTMLElement && el.dataset.day) as HTMLElement | undefined;
        if (col?.dataset.day) toDay = col.dataset.day;
      }
      current = { ...current, started: true, to: { day: toDay, ...times } };
      setDrag(current);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDrag(null);
      if (!current.started) return;
      // The click that follows a drag must not open the card.
      justDragged.current = true;
      setTimeout(() => (justDragged.current = false), 0);
      void applyTimes(target, title, current.from, current.to);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  /** Hide a Google event in Helm only (one occurrence, its series, or its whole calendar). Google is untouched. */
  async function hideEvent(ev: CalendarEvent, scope: CalendarHide["scope"]) {
    const key = scope === "event" ? ev.id : scope === "series" ? ev.series_id : ev.calendar_id;
    if (!key) return;
    const label = scope === "calendar" ? ev.calendar_name ?? "Calendar" : ev.title;
    setOpenGcal(null);
    await mutate(db().from("calendar_hides").upsert({ scope, key, label }, { onConflict: "user_id,scope,key", ignoreDuplicates: true }));
  }

  /** Delete one of my own solo events from Google (asks once first; Google can't undo it from Helm). */
  async function deleteEvent(ev: CalendarEvent) {
    if (!confirmDelete) return setConfirmDelete(true);
    setConfirmDelete(false);
    const res = await deleteCalendarEvent(ev.id);
    if (res === "needs_write") return setCanWrite(false);
    if (res === "ok") {
      setOpenGcal(null);
      setGcalEvents((list) => list.filter((e) => e.id !== ev.id));
    }
  }

  async function unhideEvent(ev: CalendarEvent) {
    const rule = hideFor(ev, hides);
    setOpenGcal(null);
    if (rule) await mutate(db().from("calendar_hides").delete().eq("id", rule.id));
  }

  function handleDayColumnClick(e: React.MouseEvent<HTMLDivElement>, date: string) {
    if (justDragged.current || pressedOnItem.current) return;
    openSlotPopover(date, minuteAt(e));
  }

  return (
    <>
      {/* Right Pane: Exact-Scale Sticky Scrollable 1/3/5-Day Calendar */}
      <section
        ref={calRef}
        data-calendar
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
            {(shown.hiddenCount > 0 || showHidden) && (
              <button
                type="button"
                onClick={() => setShowHidden((v) => !v)}
                aria-pressed={showHidden}
                aria-label={showHidden ? "Hide hidden" : `${shown.hiddenCount} hidden`}
                title={showHidden ? "Stop showing the Google events you hid" : `Show the ${shown.hiddenCount} Google events you hid in Helm`}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 whitespace-nowrap rounded-[var(--radius-control)] px-2 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--navy)] aria-pressed:bg-[var(--primary-soft)] aria-pressed:text-[var(--navy)] md:min-h-9 md:min-w-9"
              >
                {showHidden ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
                {!showHidden && <span aria-hidden>{shown.hiddenCount}</span>}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
            {/* 1/3/5 Day Switcher (Desktop/Tablet; mobile defaults cleanly to 1 Day) */}
            <div className="hidden rounded-[10px] bg-[var(--surface-muted)] p-1 md:inline-flex">
              {(week ? ([1, 3, 5, 7] as const) : ([1, 3, 5] as const)).map((n) => (
                <button
                  key={n}
                  onClick={() => setDaySpan(n)}
                  className={`whitespace-nowrap rounded-[var(--radius-control)] px-2.5 py-1 text-xs font-medium transition ${
                    daySpan === n ? "bg-white text-[var(--navy)] shadow-xs" : "text-[var(--muted)]"
                  }`}
                >
                  {n === 7 ? "Week" : `${n} ${n === 1 ? "Day" : "Days"}`}
                </button>
              ))}
            </div>

            <div className={`${week ? "hidden" : "inline-flex"} rounded-[10px] bg-[var(--surface-muted)] p-1`}>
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
                  <button
                    type="button"
                    key={e.id}
                    onClick={() => setOpenGcal({ event: e, dayIso: d, startMin: 0, endMin: 1440 })}
                    className={`block w-full truncate rounded bg-[var(--primary-soft)] px-2 py-0.5 text-left text-[11px] font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)]/70 ${
                      e.hidden ? "border border-dashed border-[var(--line)] bg-transparent opacity-60" : ""
                    }`}
                  >
                    {e.title}
                  </button>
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
                  key: `all-${event.id}`, title: event.title, minute: -1, type: event.hidden ? "All day · Hidden" : "All day",
                  open: () => setOpenGcal({ event, dayIso: day, startMin: 0, endMin: 1440 }),
                })),
                ...(laidOutByDay[day] ?? []).flatMap((entry) => entry.kind === "task" ? [] : [{
                  key: entry.id, title: entry.title, minute: entry.startMin,
                  type: entry.kind === "gcal" ? (entry.event.hidden ? "Calendar · Hidden" : "Calendar") : "Focus Slot",
                  open: () => entry.kind === "gcal"
                    ? setOpenGcal({ event: entry.event, dayIso: day, startMin: entry.startMin, endMin: entry.endMin })
                    : setOpenBlock(entry.block),
                }]),
                ...items.filter((item) => item.due_date === day && item.due_time && !item.parent_id).map((item) => ({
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
              ref={week ? touchDropRef : undefined}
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
                    onPointerDownCapture={(e) => {
                      pressedOnItem.current = !!(e.target as HTMLElement).closest("button");
                    }}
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
                            {...touchHoldProps(task, week && !fine)}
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
                        const movable = fine && canMoveEvent(item.event, d);
                        const target: DragTarget = { type: "gcal", event: item.event };
                        const dragging = drag?.started && drag.target.type === "gcal" && drag.target.event.id === item.event.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-event={item.event.id}
                            onPointerDown={movable ? (ev) => startDrag(ev, "move", target, item.title, d, item.startMin, item.endMin) : undefined}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              if (justDragged.current) return;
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
                            className={`absolute z-10 select-none overflow-hidden rounded-lg border border-l-4 px-2 py-1 text-left text-[var(--navy)] transition hover:z-30 ${
                              movable ? "cursor-grab active:cursor-grabbing" : ""
                            } ${dragging ? "z-40 opacity-90 shadow-lg ring-2 ring-[var(--primary)]" : ""} ${
                              item.event.hidden
                                ? "border-dashed border-[var(--line)] bg-white/80 opacity-60 hover:opacity-90"
                                : "border-[var(--primary-soft)] bg-[var(--primary-soft)]/95 shadow-2xs hover:bg-[var(--primary-soft)]"
                            }`}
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
                            {movable && (
                              <span
                                aria-hidden
                                data-resize
                                title="Drag to change the length"
                                onPointerDown={(ev) => startDrag(ev, "resize", target, item.title, d, item.startMin, item.endMin)}
                                className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
                              />
                            )}
                          </button>
                        );
                      }

                      const slotTasks = items.filter((i) => !i.done_at && i.block_id === item.block.id);
                      const taskCount = slotTasks.length;
                      const slotArea = areas.find((a) => a.id === item.block.area_id);
                      // Weekly planning: how full the slot is, from the tasks' estimates (30 min when unset).
                      const booked = `${fmtHours(slotTasks.reduce((sum, i) => sum + (i.est_min ?? 30), 0))}/${fmtHours(item.endMin - item.startMin)}`;
                      const slotTarget: DragTarget = { type: "block", block: item.block };
                      const slotDragging = drag?.started && drag.target.type === "block" && drag.target.block.id === item.block.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-block={item.block.id}
                          {...dropOnBlock(item.block)}
                          onPointerDown={fine ? (ev) => startDrag(ev, "move", slotTarget, item.title, d, item.startMin, item.endMin) : undefined}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            if (justDragged.current) return;
                            setOpenBlock(item.block);
                          }}
                          style={{
                            top: `${topPx}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                            ...(slotArea ? { borderLeftColor: `var(--area-${slotArea.color})` } : {}),
                          }}
                          data-booked={week ? booked : undefined}
                          className={`absolute z-10 select-none overflow-hidden rounded-lg border border-[var(--primary-soft)] border-l-4 border-l-[var(--primary)] bg-[var(--primary-soft)]/95 px-2 py-1 text-left text-[var(--navy)] shadow-2xs transition hover:z-30 hover:bg-[var(--primary-soft)] ${
                            fine ? "cursor-grab active:cursor-grabbing" : ""
                          } ${slotDragging ? "z-40 opacity-90 shadow-lg ring-2 ring-[var(--primary)]" : ""}`}
                        >
                          {compact ? (
                            <div className="truncate text-[11px] font-semibold leading-tight">
                              {item.title} <span className="font-normal text-[var(--muted)]">{fmtMinutes(item.startMin)}</span>
                            </div>
                          ) : (
                            <>
                              <div className="truncate text-[12px] font-semibold leading-tight">{item.title}</div>
                              <div className="truncate text-[10.5px] text-[var(--muted)]">
                                {week && <span className="font-semibold text-[var(--navy)]">{booked} · </span>}
                                {range}
                                {!week && taskCount > 0 ? ` · ${taskCount} task${taskCount === 1 ? "" : "s"}` : ""}
                              </div>
                              {week && slotTasks.map((task) => (
                                <div key={task.id} className="truncate text-[10.5px] font-medium leading-snug">○ {task.title}</div>
                              ))}
                            </>
                          )}
                          {fine && (
                            <span
                              aria-hidden
                              data-resize
                              title="Drag to change the length"
                              onPointerDown={(ev) => startDrag(ev, "resize", slotTarget, item.title, d, item.startMin, item.endMin)}
                              className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
                            />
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
          onClick={() => {
            setOpenGcal(null);
            setConfirmDelete(false);
          }}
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
                {fmtFullDate(openGcal.dayIso)} ·{" "}
                {openGcal.event.all_day
                  ? "All day"
                  : `${fmtRange(openGcal.startMin, openGcal.endMin)} (${Math.round(openGcal.endMin - openGcal.startMin)}m)`}
              </p>
            </div>
            {canMoveEvent(openGcal.event, openGcal.dayIso) && (() => {
              const start = editTimes?.start ?? minToHHMM(openGcal.startMin);
              const end = editTimes?.end ?? minToHHMM(openGcal.endMin);
              const startMin = hhmmToMin(start);
              const endMin = hhmmToMin(end);
              const valid = endMin > startMin;
              const changed = startMin !== openGcal.startMin || endMin !== openGcal.endMin;
              return (
                <form
                  className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] px-4 py-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!valid || !changed) return;
                    const ev = openGcal;
                    setOpenGcal(null);
                    void applyTimes({ type: "gcal", event: ev.event }, ev.event.title,
                      { day: ev.dayIso, startMin: ev.startMin, endMin: ev.endMin }, { day: ev.dayIso, startMin, endMin });
                  }}
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Time</span>
                  <input type="time" step={900} aria-label="Starts" value={start}
                    onChange={(e) => e.target.value && setEditTimes({ start: e.target.value, end })}
                    className="min-h-11 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--navy)] md:min-h-8" />
                  <span className="text-xs text-[var(--muted)]">–</span>
                  <input type="time" step={900} aria-label="Ends" value={end}
                    onChange={(e) => e.target.value && setEditTimes({ start, end: e.target.value })}
                    className="min-h-11 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--navy)] md:min-h-8" />
                  {changed && (
                    <button type="submit" disabled={!valid}
                      className="min-h-11 rounded-lg bg-[var(--primary)] px-3 text-xs font-semibold text-white disabled:opacity-50 md:min-h-8">
                      Save time
                    </button>
                  )}
                  {!valid && <p className="w-full text-[11px] text-[var(--danger)]">The end has to be after the start.</p>}
                </form>
              );
            })()}
            {/* Hide in Helm only; Google keeps the event, so free/busy is unchanged. */}
            <div className="space-y-2 border-t border-[var(--line)] px-4 py-3">
              {openGcal.event.hidden ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-[var(--muted)]">
                    Hidden in Helm{(() => {
                      const rule = hideFor(openGcal.event, hides);
                      return rule?.scope === "calendar" ? ` (all of ${rule.label ?? "this calendar"})` : rule?.scope === "series" ? " (every occurrence)" : "";
                    })()}.
                  </p>
                  <button
                    type="button"
                    onClick={() => void unhideEvent(openGcal.event)}
                    className="min-h-11 shrink-0 rounded-lg border border-[var(--line)] bg-white px-3 text-xs font-medium text-[var(--navy)] hover:bg-[var(--surface-muted)] md:min-h-8"
                  >
                    Unhide
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Hide in Helm</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => void hideEvent(openGcal.event, "event")} className={hideChip}>
                      This one
                    </button>
                    {openGcal.event.series_id && (
                      <button type="button" onClick={() => void hideEvent(openGcal.event, "series")} className={hideChip}>
                        Every occurrence
                      </button>
                    )}
                    {openGcal.event.calendar_id && !openGcal.event.calendar_primary && (
                      <button type="button" onClick={() => void hideEvent(openGcal.event, "calendar")} className={`${hideChip} max-w-full truncate`}>
                        All from {openGcal.event.calendar_name || "this calendar"}
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--muted)]">Stays on Google Calendar, so you still show as busy.</p>
                </>
              )}
            </div>
            {openGcal.event.can_delete && (
              <div className="flex items-center justify-between gap-3 border-t border-[var(--line)] px-4 py-3">
                {canWrite === false ? (
                  <>
                    <p className="text-xs text-[var(--muted)]">To delete or move your events, let Helm edit your Google Calendar.</p>
                    <button
                      type="button"
                      onClick={() => void connectGoogleCalendar()}
                      className="min-h-11 shrink-0 rounded-lg border border-[var(--primary)] bg-white px-3 text-xs font-semibold text-[var(--primary)] hover:bg-[var(--primary-soft)] md:min-h-8"
                    >
                      Allow editing
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-xs text-[var(--muted)]">
                      {confirmDelete
                        ? openGcal.event.series_id ? "Delete this occurrence from Google Calendar?" : "Delete it from Google Calendar?"
                        : "Your own event, with nobody else invited."}
                    </p>
                    <button
                      type="button"
                      onClick={() => void deleteEvent(openGcal.event)}
                      className={`min-h-11 shrink-0 rounded-lg px-3 text-xs font-semibold md:min-h-8 ${
                        confirmDelete ? "bg-[var(--danger)] text-white" : "border border-[var(--line)] bg-white text-[var(--danger)] hover:bg-[var(--surface-muted)]"
                      }`}
                    >
                      {confirmDelete ? "Yes, delete" : "Delete from Google"}
                    </button>
                  </>
                )}
              </div>
            )}
            <div className="flex items-center justify-end gap-2 border-t border-[var(--line)] bg-[var(--surface)] px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  setOpenGcal(null);
                  setConfirmDelete(false);
                }}
                className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--text)]"
              >
                Close
              </button>
              {!openGcal.event.all_day && (
                <button
                  type="button"
                  onClick={() => {
                    const ev = openGcal;
                    setOpenGcal(null);
                    openSlotPopover(ev.dayIso, ev.startMin, ev.event.title, Math.max(15, Math.round(ev.endMin - ev.startMin)), ev.event.id);
                  }}
                  title="Replaces this event in Helm with a Helm slot. Google keeps the event, so you still show as busy."
                  className="rounded-lg bg-[var(--primary)] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--primary-hover)]"
                >
                  + Manage as Helm Slot
                </button>
              )}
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
            className="flex max-h-full w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--surface-muted)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--navy)]">{fmtFullDate(slotDraft.date)} · {slotDraft.sourceEventId ? "Take over event" : "New Slot"}</span>
              <button type="button" onClick={() => setSlotDraft(null)} className="text-xs text-[var(--muted)]">
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
              {slotDraft.sourceEventId && (
                <p className="rounded-lg bg-[var(--primary-soft)] px-3 py-2 text-xs text-[var(--navy)]">
                  This slot replaces the Google event in Helm, so you see it once. Google keeps the event, so you still show as busy.
                </p>
              )}
              {/* Quick picks: an area or project names the slot and files it (weekly planning batches by these). */}
              <div data-slot-picks className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">Slot for</div>
                <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                  {[
                    ...areas.map((a) => ({ key: a.id, name: a.name, area: a, project_id: "" })),
                    ...activeProjects.map((p) => ({ key: p.id, name: p.title, area: areas.find((a) => a.id === p.area_id), project_id: p.id })),
                  ].map((o) => {
                    const on = o.project_id ? slotProjectId === o.project_id : !slotProjectId && slotAreaId === o.area?.id && slotTitle === o.name;
                    return (
                      <button key={o.key} type="button" aria-pressed={on}
                        onClick={() => {
                          setSlotTitle(o.name);
                          setSlotAreaId(o.area?.id ?? "");
                          setSlotProjectId(o.project_id);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--navy)] hover:border-[var(--primary)] aria-pressed:border-[var(--primary)] aria-pressed:bg-[var(--primary-soft)]">
                        <span aria-hidden className="size-2 rounded-full" style={{ background: o.area ? `var(--area-${o.area.color})` : "var(--muted)" }} />
                        {o.name}
                      </button>
                    );
                  })}
                </div>
              </div>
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
                    onChange={(e) => {
                      setSlotAreaId(e.target.value);
                      setSlotProjectId("");
                    }}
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
              {batchItems.length > 0 && (
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2">
                  <div className="px-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Batch Tasks Into Slot
                  </div>
                  {batchItems.slice(0, week ? 40 : 8).map((item) => (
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
                  const chosen = batchItems.filter((i) => slotTaskIds.has(i.id)).map((i) => i.title);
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
