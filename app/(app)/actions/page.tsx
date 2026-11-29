"use client";

import { useEffect, useMemo, useState } from "react";
import { DayCalendar, fmtFullDate, fmtTotalMin } from "@/components/day-calendar";
import { CompletedTasks, ItemList } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { GroupToggle, useGroupMode } from "@/components/area-badge";
import { db, mutate, openAskHelm, useAreas, useItems } from "@/lib/data";
import { nextMonday, today } from "@/lib/dates";
import type { Item } from "@/lib/types";

export default function TodayPage() {
  const t = today();
  const [mobileTab, setMobileTab] = useState<"tasks" | "calendar">("tasks");
  const [quickText, setQuickText] = useState("");
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const [groupMode, setGroupMode] = useGroupMode("today");

  useEffect(() => {
    const saved = window.sessionStorage.getItem("helm:today:mobileTab");
    if (saved === "tasks" || saved === "calendar") setMobileTab(saved);
  }, []);

  function switchMobileTab(next: "tasks" | "calendar") {
    setMobileTab(next);
    window.sessionStorage.setItem("helm:today:mobileTab", next);
  }

  const { areas } = useAreas();
  const { items } = useItems();

  const overdue = useMemo(
    () => items.filter((i) => !i.done_at && i.due_date && i.due_date < t),
    [items, t],
  );
  const todayItems = useMemo(
    () => items.filter((i) => !i.done_at && i.due_date === t),
    [items, t],
  );

  const timed = todayItems.filter((item) => item.due_time).sort((a, b) => a.due_time!.localeCompare(b.due_time!));
  const anytime = todayItems.filter((item) => !item.due_time);

  async function addQuickTask(e: React.FormEvent) {
    e.preventDefault();
    const title = quickText.trim();
    if (!title) return;
    if (await mutate(db().from("items").insert({ title, due_date: t }))) setQuickText("");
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
            className={`min-h-11 rounded-lg text-sm font-semibold transition ${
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
            className={`min-h-11 rounded-lg text-sm font-semibold transition ${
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
            className="mb-5 hidden min-h-[46px] lg:flex items-center gap-2.5 rounded-xl border border-[#D9DEDB] bg-[#F7F7F5] px-3.5 py-2.5 md:mb-6 md:rounded-[10px]"
          >
            <span className="text-base leading-none text-[#64716D]">+</span>
            <input
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder="Add new task..."
              className="w-full bg-transparent text-sm text-[#252825] outline-none placeholder:text-[#64716D]"
            />
          </form>

          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {overdue.length + todayItems.length > 0 ? (
                <button type="button" className="min-h-11 rounded-lg px-2 text-sm font-medium text-button lg:invisible"
                  onClick={() => openAskHelm("Help me plan my tasks for today.")}>Ask Helm to plan today</button>
              ) : <span />}
              <GroupToggle mode={groupMode} onChange={setGroupMode} />
            </div>
            {/* Grouped by area, today's tasks stay in time order (timed first) so the day can still be planned. */}
            {(groupMode === "area" ? [
              { label: "Overdue", tasks: overdue },
              { label: "Today", tasks: [...timed, ...anytime] },
            ] : [
              { label: "Overdue", tasks: overdue },
              { label: "Timed", tasks: timed },
              { label: "Anytime", tasks: anytime },
            ]).filter(({ tasks }) => tasks.length > 0).map(({ label, tasks }) => (
              <section key={label} aria-label={label} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className={`font-semibold ${label === "Overdue" ? "text-area-coral" : ""}`}>{label}</h2>
                  <span className="text-xs text-muted">{fmtTotalMin(tasks)}</span>
                </div>
                <ItemList items={tasks} areas={areas} onOpen={setOpenItem} showDate={label === "Overdue"}
                  activeId={openItem?.id} grouped={groupMode === "area" && label !== "Overdue"}
                  scheduleLabel="Next week" onSchedule={label !== "Overdue" ? undefined : (item) => mutate(db().from("items").update({
                    due_date: nextMonday(t), block_id: null,
                  }).eq("id", item.id))} />
              </section>
            ))}
            {!overdue.length && !todayItems.length && <p className="text-sm text-muted">No tasks planned for today.</p>}
            <CompletedTasks areas={areas} onOpen={setOpenItem} activeId={openItem?.id} todayOnly />
          </div>
        </div>
      </section>

      <DayCalendar onOpenItem={setOpenItem}
        className={`${mobileTab === "calendar" ? "flex" : "hidden"} h-[calc(100dvh-215px)] min-h-[460px] lg:flex lg:h-full lg:min-h-0`} />

      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
    </div>
  );
}
