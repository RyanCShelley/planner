"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BlockSheet } from "@/components/block-sheet";
import { ItemSheet } from "@/components/item-sheet";
import { completeItem, db, mutate, openAskHelm, useAreas, useBlocks, useItems } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { fetchCalendarEvents, type CalendarEvent } from "@/lib/integrations";
import type { Block, Item, Part } from "@/lib/types";

const PARTS: { id: Part; label: string }[] = [
  { id: "morning", label: "Morning" },
  { id: "afternoon", label: "Afternoon" },
  { id: "evening", label: "Evening" },
];

function fmtHour(h: number) {
  if (h === 0) return "12 AM";
  if (h < 12) return `${h} AM`;
  if (h === 12) return "12 PM";
  return `${h - 12} PM`;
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

function fmtTotalMin(items: Item[]) {
  const mins = items.reduce((sum, i) => sum + (i.est_min ?? 30), 0);
  if (mins === 0) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

function eventPart(ev: CalendarEvent): Part {
  if (ev.all_day || !ev.start) return "morning";
  const h = new Date(ev.start).getHours();
  if (h < 12) return "morning";
  if (h < 17) return "afternoon";
  return "evening";
}

export default function TodayPage() {
  const t = today();
  const [startDate, setStartDate] = useState(t);
  const [daySpan, setDaySpan] = useState<1 | 3 | 5>(3);
  const [calMode, setCalMode] = useState<"24h" | "slots">("24h");
  const [quickText, setQuickText] = useState("");
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const [openBlock, setOpenBlock] = useState<Block | null>(null);
  const [gcalEvents, setGcalEvents] = useState<CalendarEvent[]>([]);
  const [slotDraft, setSlotDraft] = useState<{ date: string; hour: number; part: Part } | null>(null);
  const [slotTitle, setSlotTitle] = useState("Focus Batch");
  const [slotLen, setSlotLen] = useState(60);
  const [slotTaskIds, setSlotTaskIds] = useState<Set<string>>(new Set());
  const calScrollRef = useRef<HTMLDivElement>(null);

  const days = useMemo(
    () => Array.from({ length: daySpan }, (_, i) => addDays(startDate, i)),
    [startDate, daySpan],
  );
  const { areas } = useAreas();
  const { items } = useItems();
  const { blocks } = useBlocks(days[0], days[days.length - 1]);

  useEffect(() => {
    fetchCalendarEvents(days[0], days[days.length - 1])
      .then((res) => setGcalEvents(res.events))
      .catch(() => {});
  }, [days]);

  useEffect(() => {
    if (calMode === "24h" && calScrollRef.current) {
      const hr6 = calScrollRef.current.querySelector("[data-hour='6']") as HTMLElement | null;
      if (hr6) calScrollRef.current.scrollTop = hr6.offsetTop;
    }
  }, [calMode]);

  const areaById = useMemo(() => new Map(areas.map((a) => [a.id, a])), [areas]);
  const blockById = useMemo(() => new Map(blocks.map((b) => [b.id, b])), [blocks]);

  const overdue = useMemo(
    () => items.filter((i) => !i.done_at && i.due_date && i.due_date < t),
    [items, t],
  );
  const todayItems = useMemo(
    () => items.filter((i) => !i.done_at && (!i.due_date || i.due_date === t)),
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

  async function addQuickTask(e: React.FormEvent) {
    e.preventDefault();
    const title = quickText.trim();
    if (!title) return;
    setQuickText("");
    await mutate(db().from("items").insert({ title, due_date: t }));
  }

  function openSlotPopover(date: string, hour: number, part: Part) {
    setSlotDraft({ date, hour, part });
    setSlotTitle("Focus Batch");
    setSlotLen(60);
    setSlotTaskIds(new Set());
  }

  async function saveSlot(e: React.FormEvent) {
    e.preventDefault();
    if (!slotDraft) return;
    const hh = String(slotDraft.hour).padStart(2, "0");
    const { data } = await db()
      .from("blocks")
      .insert({
        date: slotDraft.date,
        name: slotTitle.trim() || "Focus Batch",
        part_of_day: slotDraft.part,
        length_min: slotLen,
        start_time: `${hh}:00:00`,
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

  return (
    <div className="-m-5 grid min-h-[calc(100dvh-56px)] grid-cols-1 bg-white md:-m-8 lg:h-[calc(100dvh-56px)] lg:grid-cols-[minmax(360px,1fr)_minmax(480px,1.35fr)] lg:overflow-hidden">
      {/* Left Pane: Today Action List */}
      <section className="flex min-h-0 flex-col border-b border-[#E4E7E5] lg:border-b-0 lg:border-r">
        <header className="flex min-h-[72px] shrink-0 items-center justify-between border-b border-[#E4E7E5] px-6 py-4">
          <h1 className="text-[26px] font-semibold tracking-[-0.8px] text-[#0B2436]">Today</h1>
          <span className="text-[13px] text-[#64716D]">{fmtFullDate(t)}</span>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-6">
          <form
            onSubmit={addQuickTask}
            className="mb-6 flex items-center gap-2.5 rounded-[10px] border border-[#D9DEDB] bg-[#F7F7F5] px-3.5 py-3"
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
            <div className="mb-6">
              <div className="mb-2 flex items-center justify-between rounded-lg bg-[#FCF2EF] px-3 py-2.5 text-sm font-semibold text-[#B4422D]">
                <span>Overdue · {overdue.length}</span>
                <span className="text-xs font-medium">{fmtTotalMin(overdue)}</span>
              </div>
              {overdue.map((item) => {
                const area = item.area_id ? areaById.get(item.area_id) : null;
                return (
                  <div
                    key={item.id}
                    className="flex min-h-[46px] items-center gap-3 rounded-lg px-1.5 py-2 hover:bg-[#F7F7F5]"
                  >
                    <input
                      type="checkbox"
                      onChange={() => completeItem(item.id)}
                      className="size-[18px] shrink-0 cursor-pointer accent-[#1F4D45]"
                    />
                    <button
                      onClick={() => setOpenItem(item)}
                      className="flex-1 truncate text-left text-sm text-[#252825]"
                    >
                      {item.title}
                    </button>
                    {area && (
                      <span className="rounded-md bg-[#EAF1ED] px-2 py-1 text-[11px] font-medium text-[#1F4D45]">
                        {area.name}
                      </span>
                    )}
                    <span className="rounded-md bg-[#FCEEEA] px-2 py-1 text-[11px] font-medium text-[#B4422D]">
                      {item.due_date ? daysAgoLabel(item.due_date, t) : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {PARTS.map((p) => {
            const list = byPart[p.id];
            return (
              <div key={p.id} className="mb-6">
                <div className="mb-2 flex items-center justify-between rounded-lg bg-[#F3F6F5] px-3 py-2.5 text-sm font-semibold text-[#0B2436]">
                  <span>
                    {p.label} · {list.length}
                  </span>
                  {list.length > 0 && <span className="text-xs font-medium text-[#64716D]">{fmtTotalMin(list)}</span>}
                </div>
                {list.length === 0 ? (
                  <p className="px-2 py-1 text-xs text-[#64716D]">Open</p>
                ) : (
                  list.map((item) => {
                    const area = item.area_id ? areaById.get(item.area_id) : null;
                    return (
                      <div
                        key={item.id}
                        className="flex min-h-[46px] items-center gap-3 rounded-lg px-1.5 py-2 hover:bg-[#F7F7F5]"
                      >
                        <input
                          type="checkbox"
                          onChange={() => completeItem(item.id)}
                          className="size-[18px] shrink-0 cursor-pointer accent-[#1F4D45]"
                        />
                        <button
                          onClick={() => setOpenItem(item)}
                          className="flex-1 truncate text-left text-sm text-[#252825]"
                        >
                          {item.title}
                        </button>
                        {item.est_min && (
                          <span className="rounded-md bg-[#F2F1ED] px-2 py-1 text-[11px] text-[#64716D]">
                            {item.est_min}m
                          </span>
                        )}
                        {item.repeat !== "never" && (
                          <span className="rounded-md bg-[#EAF1ED] px-2 py-1 text-[11px] text-[#1F4D45]">
                            ↻ {item.repeat}
                          </span>
                        )}
                        {area && (
                          <span className="rounded-md bg-[#EAF1ED] px-2 py-1 text-[11px] font-medium text-[#1F4D45]">
                            {area.name}
                          </span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Right Pane: Sticky Scrollable 1/3/5-Day Calendar */}
      <section className="flex h-[78dvh] min-h-0 flex-col overflow-hidden bg-white lg:h-full">
        <header className="flex min-h-[72px] shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[#E4E7E5] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-[20px] font-semibold text-[#0B2436]">{fmtMonthYear(days[0])}</h2>
            <span className="rounded-md bg-[#F3F6F5] px-2 py-0.5 text-[11px] font-semibold text-[#64716D]">
              W{isoWeek(days[0])}
            </span>
            <button
              onClick={() => setStartDate(addDays(startDate, -daySpan))}
              aria-label={`Previous ${daySpan} day${daySpan === 1 ? "" : "s"}`}
              className="px-1.5 text-lg text-[#0B2436] hover:opacity-70"
            >
              ‹
            </button>
            <button
              onClick={() => setStartDate(t)}
              className="rounded-md bg-[#F2F1ED] px-2 py-1 text-[11px] font-medium text-[#64716D] hover:text-[#0B2436]"
            >
              Today
            </button>
            <button
              onClick={() => setStartDate(addDays(startDate, daySpan))}
              aria-label={`Next ${daySpan} day${daySpan === 1 ? "" : "s"}`}
              className="px-1.5 text-lg text-[#0B2436] hover:opacity-70"
            >
              ›
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-[#E4E7E5] bg-[#F8F8F6] p-0.5">
              {([1, 3, 5] as const).map((n) => (
                <button
                  key={n}
                  onClick={() => setDaySpan(n)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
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
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  calMode === "24h" ? "bg-white text-[#0B2436] shadow-xs" : "text-[#64716D]"
                }`}
              >
                24 Hour
              </button>
              <button
                onClick={() => setCalMode("slots")}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  calMode === "slots" ? "bg-white text-[#0B2436] shadow-xs" : "text-[#64716D]"
                }`}
              >
                Morning / Midday / Evening
              </button>
            </div>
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

        {/* Full 24-Hour Independently Scrollable Grid */}
        {calMode === "24h" ? (
          <div ref={calScrollRef} className="min-h-0 flex-1 overflow-y-auto px-2.5">
            {Array.from({ length: 24 }, (_, h) => (
              <div
                key={h}
                data-hour={h}
                className="grid min-h-[64px] border-b border-[#EEF0F1]"
                style={{ gridTemplateColumns: `58px repeat(${daySpan}, minmax(0, 1fr))` }}
              >
                <div className="py-2.5 pr-2 text-right text-xs text-[#87939E]">{fmtHour(h)}</div>
                {days.map((d) => {
                  const hourBlocks = blocks.filter(
                    (b) => b.date === d && b.start_time && parseInt(b.start_time.slice(0, 2), 10) === h,
                  );
                  const hourEvents = gcalEvents.filter(
                    (e) => e.start?.startsWith(d) && !e.all_day && new Date(e.start).getHours() === h,
                  );
                  const part: Part = h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
                  return (
                    <div
                      key={d}
                      onClick={() => {
                        if (hourBlocks.length === 0 && hourEvents.length === 0) openSlotPopover(d, h, part);
                      }}
                      className="cursor-pointer space-y-1 border-l border-[#EEF0F1] p-1 hover:bg-[#FAFAF8]"
                    >
                      {hourEvents.map((e) => (
                        <div
                          key={e.id}
                          className="rounded-lg border-l-4 border-[#B69B6C] bg-[#F8F5EF] px-2.5 py-2 text-[#0B2436]"
                        >
                          <div className="truncate text-[13px] font-semibold">{e.title}</div>
                        </div>
                      ))}
                      {hourBlocks.map((b) => (
                        <button
                          key={b.id}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setOpenBlock(b);
                          }}
                          className="w-full rounded-lg border-l-4 border-[#1F4D45] bg-[#EFF4F2] px-2.5 py-2 text-left text-[#0B2436]"
                        >
                          <div className="truncate text-[13px] font-semibold">{b.name}</div>
                          <div className="text-[11px] text-[#64716D]">{b.length_min}m</div>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          /* Morning / Midday / Evening Slots Grid (with BOTH Helm blocks & Google Calendar events) */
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
                  const slotEvents = gcalEvents.filter((e) => e.start?.startsWith(d) && eventPart(e) === p.id);
                  const defaultHr = p.id === "morning" ? 9 : p.id === "afternoon" ? 13 : 18;
                  return (
                    <div
                      key={d}
                      onClick={() => openSlotPopover(d, defaultHr, p.id)}
                      className="cursor-pointer space-y-2 border-l border-[#EEF0F1] p-2 hover:bg-[#FAFAF8]"
                    >
                      {slotEvents.map((e) => (
                        <div
                          key={e.id}
                          onClick={(ev) => ev.stopPropagation()}
                          className="rounded-lg border-l-4 border-[#B69B6C] bg-[#F8F5EF] px-2.5 py-2 text-[#0B2436]"
                        >
                          <div className="truncate text-[13px] font-semibold">{e.title}</div>
                        </div>
                      ))}
                      {slotBlocks.map((b) => (
                        <button
                          key={b.id}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setOpenBlock(b);
                          }}
                          className="w-full rounded-lg border-l-4 border-[#1F4D45] bg-[#EFF4F2] px-2.5 py-2 text-left text-[#0B2436]"
                        >
                          <div className="truncate text-[13px] font-semibold">{b.name}</div>
                          <div className="text-[11px] text-[#64716D]">{b.length_min}m</div>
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
              <span className="text-xs font-semibold text-[#0B2436]">
                {fmtFullDate(slotDraft.date)} · {fmtHour(slotDraft.hour)}
              </span>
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
              <div className="flex gap-1.5">
                {[30, 60, 90, 120].map((m) => (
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
                    {m}m
                  </button>
                ))}
              </div>
              {todayItems.length > 0 && (
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[#E4E7E5] bg-[#FAFAF8] p-2">
                  <div className="px-1 text-[10px] font-semibold uppercase tracking-wide text-[#64716D]">
                    Batch Tasks Into Slot
                  </div>
                  {todayItems.slice(0, 6).map((item) => (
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
