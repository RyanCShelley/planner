"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BlockSheet } from "@/components/block-sheet";
import { ItemSheet } from "@/components/item-sheet";
import { completeItem, db, mutate, useAreas, useBlocks, useItems } from "@/lib/data";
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

export default function TodayPage() {
  const t = today();
  const [startDate, setStartDate] = useState(t);
  const [calMode, setCalMode] = useState<"24h" | "slots">("24h");
  const [quickText, setQuickText] = useState("");
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const [openBlock, setOpenBlock] = useState<Block | null>(null);
  const [gcalEvents, setGcalEvents] = useState<CalendarEvent[]>([]);
  const calScrollRef = useRef<HTMLDivElement>(null);

  const days = useMemo(() => [startDate, addDays(startDate, 1), addDays(startDate, 2)], [startDate]);
  const { areas } = useAreas();
  const { items } = useItems();
  const { blocks } = useBlocks(days[0], days[2]);

  useEffect(() => {
    fetchCalendarEvents(days[0], days[2])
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

  async function addTimeSlot(date: string, hour: number, part: Part) {
    const hh = String(hour).padStart(2, "0");
    await mutate(
      db().from("blocks").insert({
        date,
        name: "Focus Block",
        part_of_day: part,
        length_min: 60,
        start_time: `${hh}:00:00`,
      }),
    );
  }

  return (
    <div className="-m-5 grid min-h-[calc(100dvh-56px)] grid-cols-1 bg-white md:-m-8 lg:grid-cols-[minmax(360px,1fr)_minmax(480px,1.3fr)]">
      {/* Left Pane: Today Action List (preview.html) */}
      <section className="flex flex-col border-b border-[#E4E7E5] lg:border-b-0 lg:border-r">
        <header className="flex min-h-[72px] items-center justify-between border-b border-[#E4E7E5] px-6 py-4">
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
                      {item.due_date}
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
                        {item.repeat !== "never" && (
                          <span className="rounded-md bg-[#F2F1ED] px-2 py-1 text-[11px] text-[#64716D]">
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

      {/* Right Pane: 3-Day Calendar (24-Hour OR Morning/Midday/Evening Toggle) */}
      <section className="flex flex-col overflow-hidden bg-white">
        <header className="flex min-h-[72px] flex-wrap items-center justify-between gap-3 border-b border-[#E4E7E5] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[20px] font-semibold text-[#0B2436]">{fmtMonthYear(days[0])}</h2>
            <button
              onClick={() => setStartDate(addDays(startDate, -3))}
              aria-label="Previous 3 days"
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
              onClick={() => setStartDate(addDays(startDate, 3))}
              aria-label="Next 3 days"
              className="px-1.5 text-lg text-[#0B2436] hover:opacity-70"
            >
              ›
            </button>
          </div>

          <div className="flex items-center gap-2">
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

        {/* Day Column Headers */}
        <div className="grid grid-cols-[58px_repeat(3,minmax(0,1fr))] border-b border-[#E4E7E5] px-2.5 text-center text-[13px]">
          <div className="py-3.5 text-xs text-[#64716D]">EST</div>
          {days.map((d) => {
            const isToday = d === t;
            return (
              <div key={d} className={`py-3.5 ${isToday ? "font-semibold text-[#0B2436]" : "text-[#64716D]"}`}>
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

        {/* Full 24-Hour Scrollable Grid */}
        {calMode === "24h" ? (
          <div ref={calScrollRef} className="flex-1 overflow-y-auto px-2.5">
            {Array.from({ length: 24 }, (_, h) => (
              <div
                key={h}
                data-hour={h}
                className="grid min-h-[64px] grid-cols-[58px_repeat(3,minmax(0,1fr))] border-b border-[#EEF0F1]"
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
                        if (hourBlocks.length === 0 && hourEvents.length === 0) addTimeSlot(d, h, part);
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
          /* Morning / Midday / Evening Slots Grid */
          <div className="flex-1 overflow-y-auto px-2.5">
            {PARTS.map((p) => (
              <div
                key={p.id}
                className="grid min-h-[160px] grid-cols-[78px_repeat(3,minmax(0,1fr))] border-b border-[#E4E7E5]"
              >
                <div className="bg-[#FAFAF8] px-2.5 py-4 text-right text-xs font-semibold text-[#64716D]">
                  {p.label === "Afternoon" ? "Midday" : p.label}
                </div>
                {days.map((d) => {
                  const slotBlocks = blocks.filter((b) => b.date === d && b.part_of_day === p.id);
                  return (
                    <div key={d} className="space-y-2 border-l border-[#EEF0F1] p-2">
                      {slotBlocks.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => setOpenBlock(b)}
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

      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
      {openBlock && <BlockSheet block={openBlock} areas={areas} onClose={() => setOpenBlock(null)} />}
    </div>
  );
}
