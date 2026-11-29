"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BlockSheet } from "@/components/block-sheet";
import { ItemSheet } from "@/components/item-sheet";
import { completeItem, db, mutate, openAskHelm, useAreas, useBlocks, useItems } from "@/lib/data";
import { addDays, nextMonday, today } from "@/lib/dates";
import { fetchCalendarEvents, type CalendarEvent } from "@/lib/integrations";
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
  | { kind: "block"; id: string; title: string; startMin: number; endMin: number; block: Block };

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

function fmtFullDate(iso: string) {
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

function daysAgoLabel(due: string, ref: string) {
  const diff = Math.round((new Date(ref).getTime() - new Date(due).getTime()) / 86400000);
  if (diff <= 0) return due;
  return `${diff}d ago`;
}

function areaBadgeStyle(color: string) {
  return {
    color: `var(--area-${color})`,
    backgroundColor: `color-mix(in srgb, var(--area-${color}) 14%, white)`,
  };
}

function fmtTotalMin(items: Item[]) {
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

export default function TodayPage() {
  const t = today();
  const [startDate, setStartDate] = useState(t);
  const [daySpan, setDaySpan] = useState<1 | 3 | 5>(3);
  const [mobileTab, setMobileTab] = useState<"tasks" | "calendar">("tasks");
  const [collapsedParts, setCollapsedParts] = useState<Record<string, boolean>>({});
  const [calMode, setCalMode] = useState<"24h" | "slots">("24h");
  const [quickText, setQuickText] = useState("");
  const [openItem, setOpenItem] = useState<Item | null>(null);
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

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.innerWidth < 768) setDaySpan(1);
    const saved = window.sessionStorage.getItem("helm:today:mobileTab");
    if (saved === "tasks" || saved === "calendar") setMobileTab(saved);
  }, []);

  function switchMobileTab(next: "tasks" | "calendar") {
    setMobileTab(next);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("helm:today:mobileTab", next);
    }
  }

  const days = useMemo(
    () => Array.from({ length: daySpan }, (_, i) => addDays(startDate, i)),
    [startDate, daySpan],
  );
  const { areas } = useAreas();
  const { items } = useItems();
  const { blocks } = useBlocks(days[0], days[days.length - 1]);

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

  const areaById = useMemo(() => new Map(areas.map((a) => [a.id, a])), [areas]);
  const blockById = useMemo(() => new Map(blocks.map((b) => [b.id, b])), [blocks]);

  const overdue = useMemo(
    () => items.filter((i) => !i.done_at && i.due_date && i.due_date < t),
    [items, t],
  );
  const todayItems = useMemo(
    () => items.filter((i) => !i.done_at && i.due_date === t),
    [items, t],
  );

  const byPart = useMemo(() => {
    const map: Record<Part, Item[]> = { morning: [], afternoon: [], evening: [] };
    for (const item of todayItems) {
      const blk = item.block_id ? blockById.get(item.block_id) : undefined;
      const part: Part = blk?.part_of_day ?? "morning";
      map[part].push(item);
    }
    return map;
  }, [todayItems, blockById]);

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
      map[d] = layoutDayItems(list);
    }
    return map;
  }, [days, gcalEvents, blocks]);

  async function addQuickTask(e: React.FormEvent) {
    e.preventDefault();
    const title = quickText.trim();
    if (!title) return;
    setQuickText("");
    await mutate(db().from("items").insert({ title, due_date: t }));
  }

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
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const rawMin = (y / HOUR_PX) * 60;
    const snapped = Math.max(0, Math.min(23 * 60 + 45, Math.floor(rawMin / 15) * 15));
    openSlotPopover(date, snapped);
  }

  return (
    <div className="-mx-4 -mt-4 flex flex-col bg-white md:-m-8 lg:grid lg:h-[calc(100dvh-56px)] lg:grid-cols-[minmax(360px,1fr)_minmax(480px,1.35fr)] lg:overflow-hidden">
      {/* Mobile Header + Segmented Control (Tasks | Calendar) */}
      <div className="space-y-3 border-b border-[#E4E7E5] bg-white px-4 pb-3.5 pt-4 lg:hidden">
        <div className="flex items-baseline justify-between">
          <h1 className="text-[26px] font-bold tracking-[-0.8px] text-[#0B2436]">Today</h1>
          <span className="text-[13px] font-medium text-[#64716D]">{fmtFullDate(t)}</span>
        </div>
        <div role="tablist" aria-label="Today view" className="grid grid-cols-2 rounded-xl bg-[#F3F6F5] p-1">
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === "tasks"}
            onClick={() => switchMobileTab("tasks")}
            className={`min-h-[40px] rounded-lg text-sm font-semibold transition ${
              mobileTab === "tasks" ? "bg-white text-[#0B2436] shadow-xs" : "text-[#64716D]"
            }`}
          >
            Tasks
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === "calendar"}
            onClick={() => switchMobileTab("calendar")}
            className={`min-h-[40px] rounded-lg text-sm font-semibold transition ${
              mobileTab === "calendar" ? "bg-white text-[#0B2436] shadow-xs" : "text-[#64716D]"
            }`}
          >
            Calendar
          </button>
        </div>
      </div>

      {/* Left Pane: Today Action List */}
      <section
        className={`${
          mobileTab === "tasks" ? "flex" : "hidden"
        } min-h-0 flex-col lg:flex lg:border-r lg:border-[#E4E7E5]`}
      >
        <header className="hidden min-h-[72px] shrink-0 items-center justify-between border-b border-[#E4E7E5] px-6 py-4 lg:flex">
          <h1 className="text-[26px] font-semibold tracking-[-0.8px] text-[#0B2436]">Today</h1>
          <span className="text-[13px] text-[#64716D]">{fmtFullDate(t)}</span>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-4 md:px-5 md:py-6">
          <form
            onSubmit={addQuickTask}
            className="mb-5 flex min-h-[46px] items-center gap-2.5 rounded-xl border border-[#D9DEDB] bg-[#F7F7F5] px-3.5 py-2.5 md:mb-6 md:rounded-[10px]"
          >
            <span className="text-base leading-none text-[#64716D]">+</span>
            <input
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder="Add new task..."
              className="w-full bg-transparent text-sm text-[#252825] outline-none placeholder:text-[#64716D]"
            />
          </form>

          {overdue.length > 0 && (
            <div className="mb-4 md:mb-6">
              <div className="mb-2 flex items-center justify-between rounded-xl bg-[#FCF2EF] px-3.5 py-2.5 text-sm font-semibold text-[#B4422D] md:rounded-lg md:px-3">
                <span>Overdue · {overdue.length}</span>
                <span className="text-xs font-medium">{fmtTotalMin(overdue)}</span>
              </div>
              <div className="divide-y divide-[#EEF0F1] md:divide-y-0">
                {overdue.map((item) => {
                  const area = item.area_id ? areaById.get(item.area_id) : null;
                  return (
                    <div
                      key={item.id}
                      className="flex min-h-[48px] items-start gap-3 py-2.5 md:items-center md:rounded-lg md:px-1.5 md:py-2 md:hover:bg-[#F7F7F5]"
                    >
                      <input
                        type="checkbox"
                        onChange={() => completeItem(item.id)}
                        className="mt-0.5 size-5 shrink-0 cursor-pointer accent-[#1F4D45] md:mt-0 md:size-[18px]"
                      />
                      <div className="min-w-0 flex-1 md:flex md:items-center md:gap-2">
                        <button
                          onClick={() => setOpenItem(item)}
                          className="line-clamp-2 w-full text-left text-sm font-medium leading-snug text-[#252825] md:line-clamp-1 md:flex-1 md:font-normal"
                        >
                          {item.title}
                        </button>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 md:mt-0 md:shrink-0">
                          {area && (
                            <span
                              style={areaBadgeStyle(area.color)}
                              className="rounded-md px-2 py-0.5 text-[11px] font-medium md:py-1"
                            >
                              {area.name}
                            </span>
                          )}
                          <span className="rounded-md bg-[#FCEEEA] px-2 py-0.5 text-[11px] font-medium text-[#B4422D] md:py-1">
                            {item.due_date ? daysAgoLabel(item.due_date, t) : ""}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {PARTS.map((p) => {
            const list = byPart[p.id];
            const isCollapsed = collapsedParts[p.id] ?? list.length === 0;
            return (
              <div key={p.id} className="mb-3.5 md:mb-6">
                <button
                  type="button"
                  onClick={() => setCollapsedParts((prev) => ({ ...prev, [p.id]: !isCollapsed }))}
                  className="mb-1.5 flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[#F3F6F5] px-3.5 py-2.5 text-left text-sm font-semibold text-[#0B2436] md:mb-2 md:min-h-0 md:rounded-lg md:px-3"
                >
                  <span>
                    {p.label} · {list.length}
                  </span>
                  <span className="flex items-center gap-2 text-xs font-medium text-[#64716D]">
                    {list.length > 0 && <span>{fmtTotalMin(list)}</span>}
                    <span className="text-sm leading-none md:hidden">{isCollapsed ? "⌄" : "⌃"}</span>
                  </span>
                </button>
                {!isCollapsed &&
                  (list.length === 0 ? (
                    <p className="px-3 py-1.5 text-xs text-[#64716D]">No tasks scheduled</p>
                  ) : (
                    <div className="divide-y divide-[#EEF0F1] md:divide-y-0">
                      {list.map((item) => {
                        const area = item.area_id ? areaById.get(item.area_id) : null;
                        const est = item.est_min ?? 30;
                        return (
                          <div
                            key={item.id}
                            className="flex min-h-[48px] items-start gap-3 py-2.5 md:items-center md:rounded-lg md:px-1.5 md:py-2 md:hover:bg-[#F7F7F5]"
                          >
                            <input
                              type="checkbox"
                              onChange={() => completeItem(item.id)}
                              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-[#1F4D45] md:mt-0 md:size-[18px]"
                            />
                            <div className="min-w-0 flex-1 md:flex md:items-center md:gap-2">
                              <button
                                onClick={() => setOpenItem(item)}
                                className="line-clamp-2 w-full text-left text-sm font-medium leading-snug text-[#252825] md:line-clamp-1 md:flex-1 md:font-normal"
                              >
                                {item.title}
                              </button>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 md:mt-0 md:shrink-0">
                                {area && (
                                  <span
                                    style={areaBadgeStyle(area.color)}
                                    className="rounded-md px-2 py-0.5 text-[11px] font-medium md:py-1"
                                  >
                                    {area.name}
                                  </span>
                                )}
                                <select
                                  aria-label={`Time estimate for ${item.title}`}
                                  value={est}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) =>
                                    mutate(db().from("items").update({ est_min: Number(e.target.value) }).eq("id", item.id))
                                  }
                                  className="cursor-pointer rounded-md bg-[#F2F1ED] px-2 py-0.5 text-[11px] font-medium text-[#64716D] outline-none hover:text-[#0B2436] md:py-1"
                                >
                                  {[15, 30, 45, 60, 90, 120, 180].map((m) => (
                                    <option key={m} value={m}>
                                      🕒 {m < 60 ? `${m}m` : m % 60 === 0 ? `${m / 60}h` : `${Math.floor(m / 60)}h ${m % 60}m`}
                                    </option>
                                  ))}
                                </select>
                                {item.repeat !== "never" && (
                                  <span className="rounded-md bg-[#EAF1ED] px-2 py-0.5 text-[11px] text-[#1F4D45] md:py-1">
                                    ↻ {item.repeat}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    mutate(db().from("items").update({ due_date: nextMonday(t), block_id: null }).eq("id", item.id));
                                  }}
                                  title={`Push to Next Week (${nextMonday(t)})`}
                                  className="rounded-md border border-[#E4E7E5] bg-white px-2 py-0.5 text-[11px] font-medium text-[#64716D] transition hover:border-[#0B2436] hover:text-[#0B2436] md:py-1"
                                >
                                  → Next Wk
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
              </div>
            );
          })}
        </div>
      </section>

      {/* Right Pane: Exact-Scale Sticky Scrollable 1/3/5-Day Calendar */}
      <section
        className={`${
          mobileTab === "calendar" ? "flex" : "hidden"
        } h-[calc(100dvh-215px)] min-h-[460px] flex-col overflow-hidden bg-white lg:flex lg:h-full lg:min-h-0`}
      >
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#E4E7E5] px-4 py-3 md:min-h-[72px] md:px-5">
          <div className="flex items-center gap-1.5 md:gap-2">
            <h2 className="text-[18px] font-semibold text-[#0B2436] md:text-[20px]">{fmtMonthYear(days[0])}</h2>
            <span className="rounded-md bg-[#F3F6F5] px-2 py-0.5 text-[11px] font-semibold text-[#64716D]">
              W{isoWeek(days[0])}
            </span>
            <button
              onClick={() => setStartDate(addDays(startDate, -1))}
              aria-label="Previous day"
              title="Slide back 1 day"
              className="grid size-9 place-items-center rounded-md text-lg text-[#0B2436] hover:bg-[#F3F6F5] md:size-auto md:px-1.5 md:py-0.5"
            >
              ‹
            </button>
            <button
              onClick={() => setStartDate(t)}
              className="min-h-[34px] rounded-md bg-[#F2F1ED] px-2.5 py-1 text-[11px] font-medium text-[#64716D] hover:text-[#0B2436] md:min-h-0"
            >
              Today
            </button>
            <button
              onClick={() => setStartDate(addDays(startDate, 1))}
              aria-label="Next day"
              title="Slide forward 1 day"
              className="grid size-9 place-items-center rounded-md text-lg text-[#0B2436] hover:bg-[#F3F6F5] md:size-auto md:px-1.5 md:py-0.5"
            >
              ›
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
            {/* 1/3/5 Day Switcher (Desktop/Tablet; mobile defaults cleanly to 1 Day) */}
            <div className="hidden rounded-full border border-[#E4E7E5] bg-[#F8F8F6] p-0.5 md:inline-flex">
              {([1, 3, 5] as const).map((n) => (
                <button
                  key={n}
                  onClick={() => setDaySpan(n)}
                  className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    daySpan === n ? "bg-white text-[#0B2436] shadow-xs" : "text-[#64716D]"
                  }`}
                >
                  {n} {n === 1 ? "Day" : "Days"}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-full border border-[#E4E7E5] bg-[#F8F8F6] p-0.5">
              <button
                onClick={() => setCalMode("24h")}
                className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition md:px-3 ${
                  calMode === "24h" ? "bg-white text-[#0B2436] shadow-xs" : "text-[#64716D]"
                }`}
              >
                24 Hour
              </button>
              <button
                onClick={() => setCalMode("slots")}
                className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition md:px-3 ${
                  calMode === "slots" ? "bg-white text-[#0B2436] shadow-xs" : "text-[#64716D]"
                }`}
              >
                <span className="md:hidden">Slots</span>
                <span className="hidden md:inline">Morning / Midday / Evening</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => openSlotPopover(days[0], 9 * 60)}
              className="whitespace-nowrap rounded-full border border-[#1F4D45] bg-[#EAF1EF] px-3 py-1 text-xs font-semibold text-[#1F4D45] hover:bg-[#1F4D45] hover:text-white"
            >
              + New Slot
            </button>
          </div>
        </header>

        {/* Pinned Day Column Headers */}
        <div
          className="grid shrink-0 border-b border-[#E4E7E5] bg-white px-2.5 text-center text-[13px]"
          style={{
            gridTemplateColumns: `${calMode === "24h" ? "58px" : "78px"} repeat(${daySpan}, minmax(0, 1fr))`,
          }}
        >
          <div className="py-3 text-xs text-[#64716D]">EST</div>
          {days.map((d) => {
            const isToday = d === t;
            return (
              <div key={d} className={`py-3 ${isToday ? "font-semibold text-[#0B2436]" : "text-[#64716D]"}`}>
                {fmtShortDay(d)}
                <span
                  className={`ml-1.5 inline-block rounded-lg px-2 py-0.5 text-xs ${
                    isToday ? "bg-[#0B2436] text-white" : ""
                  }`}
                >
                  {Number(d.slice(8))}
                </span>
              </div>
            );
          })}
        </div>

        {/* All-Day Events Strip (when present) */}
        {calMode === "24h" && hasAnyAllDay && (
          <div
            className="grid shrink-0 border-b border-[#E4E7E5] bg-[#FAFAF8] px-2.5 py-1.5 text-xs"
            style={{ gridTemplateColumns: `58px repeat(${daySpan}, minmax(0, 1fr))` }}
          >
            <div className="pr-2 text-right text-[10px] font-medium text-[#64716D]">All day</div>
            {days.map((d) => (
              <div key={d} className="space-y-1 border-l border-[#EEF0F1] px-1">
                {(allDayByDay[d] ?? []).map((e) => (
                  <div
                    key={e.id}
                    className="truncate rounded bg-[#F8F5EF] px-2 py-0.5 text-[11px] font-medium text-[#0B2436]"
                  >
                    {e.title}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Exact-to-the-Minute 24-Hour Timeline */}
        {calMode === "24h" ? (
          <div ref={calScrollRef} className="min-h-0 flex-1 overflow-y-auto px-2.5">
            <div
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
                    className="absolute right-2 text-right text-[11px] text-[#87939E]"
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
                    onClick={(e) => handleDayColumnClick(e, d)}
                    className="relative cursor-pointer border-l border-[#EEF0F1]"
                    style={{ height: `${TOTAL_PX}px` }}
                  >
                    {/* Hourly + Half-hour Hairlines */}
                    {Array.from({ length: 24 }, (_, h) => (
                      <div
                        key={h}
                        className="pointer-events-none absolute inset-x-0 border-t border-[#EEF0F1]"
                        style={{ top: `${h * HOUR_PX}px`, height: `${HOUR_PX}px` }}
                      >
                        <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-[#F4F5F6]" />
                      </div>
                    ))}

                    {/* Current Time Indicator */}
                    {isToday && (
                      <div
                        className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                        style={{ top: `${(nowMin / 60) * HOUR_PX}px` }}
                      >
                        <span className="-ml-1 size-2 rounded-full bg-[#B4422D]" />
                        <div className="h-[1.5px] flex-1 bg-[#B4422D]" />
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
                              borderLeftColor: item.event.color || "#B69B6C",
                            }}
                            className="absolute z-10 overflow-hidden rounded-lg border border-[#E6D9C0] border-l-4 bg-[#F8F5EF]/95 px-2 py-1 text-left text-[#0B2436] shadow-2xs transition hover:z-30 hover:bg-[#F3ECE0]"
                          >
                            {compact ? (
                              <div className="truncate text-[11px] font-semibold leading-tight">
                                {item.title} <span className="font-normal text-[#64716D]">{fmtMinutes(item.startMin)}</span>
                              </div>
                            ) : (
                              <>
                                <div className="truncate text-[12px] font-semibold leading-tight">{item.title}</div>
                                <div className="truncate text-[10.5px] text-[#64716D]">{range}</div>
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
                          className="absolute z-10 overflow-hidden rounded-lg border border-[#CBE0D9] border-l-4 border-l-[#1F4D45] bg-[#EFF4F2]/95 px-2 py-1 text-left text-[#0B2436] shadow-2xs transition hover:z-30 hover:bg-[#E4EFEA]"
                        >
                          {compact ? (
                            <div className="truncate text-[11px] font-semibold leading-tight">
                              {item.title} <span className="font-normal text-[#64716D]">{fmtMinutes(item.startMin)}</span>
                            </div>
                          ) : (
                            <>
                              <div className="truncate text-[12px] font-semibold leading-tight">{item.title}</div>
                              <div className="truncate text-[10.5px] text-[#64716D]">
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
          <div className="min-h-0 flex-1 overflow-y-auto px-2.5">
            {PARTS.map((p) => (
              <div
                key={p.id}
                className="grid min-h-[160px] border-b border-[#E4E7E5]"
                style={{ gridTemplateColumns: `78px repeat(${daySpan}, minmax(0, 1fr))` }}
              >
                <div className="bg-[#FAFAF8] px-2.5 py-4 text-right text-xs font-semibold text-[#64716D]">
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
                      className="cursor-pointer space-y-2 border-l border-[#EEF0F1] p-2 hover:bg-[#FAFAF8]"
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
                          className="w-full rounded-lg border-l-4 border-[#B69B6C] bg-[#F8F5EF] px-2.5 py-2 text-left text-[#0B2436]"
                        >
                          <div className="truncate text-[13px] font-semibold">{it.title}</div>
                          <div className="text-[11px] text-[#64716D]">{fmtRange(it.startMin, it.endMin)}</div>
                        </button>
                      ))}
                      {slotBlocks.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setOpenBlock(b);
                          }}
                          className="w-full rounded-lg border-l-4 border-[#1F4D45] bg-[#EFF4F2] px-2.5 py-2 text-left text-[#0B2436]"
                        >
                          <div className="truncate text-[13px] font-semibold">{b.name}</div>
                          <div className="text-[11px] text-[#64716D]">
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
          className="fixed inset-0 z-50 grid place-items-center bg-[#0B2436]/35 p-4"
          onClick={() => setOpenGcal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#E4E7E5] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7E5] bg-[#F8F5EF] px-4 py-3">
              <span className="text-xs font-semibold text-[#0B2436]">
                {openGcal.event.calendar_name || "Google Calendar"}
              </span>
              <button type="button" onClick={() => setOpenGcal(null)} className="text-xs text-[#64716D]">
                ✕
              </button>
            </div>
            <div className="space-y-2 p-4">
              <h3 className="text-base font-semibold text-[#0B2436]">{openGcal.event.title}</h3>
              <p className="text-xs text-[#64716D]">
                {fmtFullDate(openGcal.dayIso)} · {fmtRange(openGcal.startMin, openGcal.endMin)} (
                {Math.round(openGcal.endMin - openGcal.startMin)}m)
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-[#E4E7E5] bg-[#FAFAF8] px-4 py-3">
              <button
                type="button"
                onClick={() => setOpenGcal(null)}
                className="rounded-lg border border-[#E4E7E5] bg-white px-3 py-1.5 text-xs font-medium text-[#252825]"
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
                className="rounded-lg bg-[#1F4D45] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#286459]"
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
          className="fixed inset-0 z-50 grid place-items-center bg-[#0B2436]/35 p-4"
          onClick={() => setSlotDraft(null)}
        >
          <form
            onSubmit={saveSlot}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#E4E7E5] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7E5] bg-[#F8F8F6] px-4 py-3">
              <span className="text-xs font-semibold text-[#0B2436]">{fmtFullDate(slotDraft.date)} · New Slot</span>
              <button type="button" onClick={() => setSlotDraft(null)} className="text-xs text-[#64716D]">
                ✕
              </button>
            </div>
            <div className="space-y-3 p-4">
              <input
                value={slotTitle}
                onChange={(e) => setSlotTitle(e.target.value)}
                autoFocus
                placeholder="Slot name…"
                className="w-full rounded-lg border border-[#E4E7E5] bg-[#FAFAF8] px-3 py-2 text-sm font-medium text-[#0B2436] outline-none focus:border-[#1F4D45] focus:bg-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] font-medium text-[#64716D]">
                  Start Time
                  <input
                    type="time"
                    step={900}
                    value={slotDraft.startTime}
                    onChange={(e) => setSlotDraft({ ...slotDraft, startTime: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E4E7E5] bg-[#FAFAF8] px-2.5 py-1.5 text-xs text-[#0B2436] outline-none focus:border-[#1F4D45]"
                  />
                </label>
                <label className="text-[11px] font-medium text-[#64716D]">
                  Area
                  <select
                    value={slotAreaId}
                    onChange={(e) => setSlotAreaId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E4E7E5] bg-[#FAFAF8] px-2.5 py-1.5 text-xs text-[#0B2436] outline-none focus:border-[#1F4D45]"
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
                        ? "border-[#1F4D45] bg-[#EAF1EF] text-[#1F4D45]"
                        : "border-[#E4E7E5] text-[#64716D]"
                    }`}
                  >
                    {m >= 60 ? `${m / 60}h` : `${m}m`}
                  </button>
                ))}
              </div>
              {todayItems.length > 0 && (
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[#E4E7E5] bg-[#FAFAF8] p-2">
                  <div className="px-1 text-[10px] font-semibold uppercase tracking-wide text-[#64716D]">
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
                        className="accent-[#1F4D45]"
                      />
                      <span className="truncate text-[#252825]">{item.title}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-[#E4E7E5] bg-[#F8F8F6] px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  const chosen = todayItems.filter((i) => slotTaskIds.has(i.id)).map((i) => i.title);
                  openAskHelm(
                    `Do these tasks fit realistically in a ${slotLen}-minute "${slotTitle}" block? ${chosen.join(", ") || "No tasks selected yet."}`,
                  );
                }}
                className="rounded-full border border-[#B69B6C]/60 bg-[#F8F5EF] px-3 py-1 text-xs font-medium text-[#0B2436]"
              >
                ✦ Ask Helm
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1F4D45] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#286459]"
              >
                Save Slot
              </button>
            </div>
          </form>
        </div>
      )}

      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
      {openBlock && <BlockSheet block={openBlock} areas={areas} onClose={() => setOpenBlock(null)} />}
    </div>
  );
}
