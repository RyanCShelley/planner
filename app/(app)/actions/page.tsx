"use client";

import { useEffect, useMemo, useState } from "react";
import { DayCalendar, fmtFullDate, fmtTotalMin, useMediaQuery } from "@/components/day-calendar";
import { useListPane } from "@/components/list-pane";
import { CompletedTasks, ItemList } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { GroupToggle, useGroupMode } from "@/components/area-badge";
import { TodaySummary } from "@/components/today-summary";
import { DaySwitcher, dayHeading } from "@/components/day-switcher";
import { Segmented } from "@/components/ui/segmented";
import { Moon, Plus, Sun } from "lucide-react";
import { dropOutOfThree, TodayThree } from "@/components/today-three";
import { DeckPlayer, DeckRing } from "@/components/life-deck";
import { EndDay, EndDayCard, StartDay } from "@/components/start-end-day";
import { TodayDisciplines } from "@/components/disciplines";
import { db, mutate, useAreas, useDayPicks, useItems } from "@/lib/data";
import { addTasks } from "@/lib/auto-area";
import { nextMonday, today, weekStart } from "@/lib/dates";
import { TaskFilterBar, TaskGroups } from "@/components/task-groups";
import { FILTERS, type TaskFilter } from "@/lib/tasks-view";
import { isInbox, moveTask, onDay, useTaskDrop } from "@/lib/task-moves";
import type { Item } from "@/lib/types";

export default function TodayPage() {
  const t = today();
  const [mobileTab, setMobileTab] = useState<"tasks" | "calendar">("tasks");
  const pane = useListPane(useMediaQuery("(min-width: 1024px)"));
  const [quickText, setQuickText] = useState("");
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const [groupMode, setGroupMode] = useGroupMode("today");
  const [closing, setClosing] = useState(false);
  const [playing, setPlaying] = useState(false);
  // The page can show another day, so a task can be pulled forward when today's list runs out.
  const [day, setDay] = useState(t);
  const isToday = day === t;
  const past = day < t;
  // Teamwork-style filters: Today is the usual page; the others list every task by project, then part.
  const [show, setShow] = useState<TaskFilter>("today");
  const [areaId, setAreaId] = useState("");
  const [roleId, setRoleId] = useState("");
  useEffect(() => {
    const asked = (new URLSearchParams(window.location.search).get("show") ?? window.sessionStorage.getItem("helm:today:show")) as TaskFilter | null;
    if (asked && FILTERS.some(([f]) => f === asked)) setShow(asked);
  }, []);
  const chooseShow = (f: TaskFilter) => {
    setShow(f);
    window.sessionStorage.setItem("helm:today:show", f);
    if (f !== "today") setDay(t);
    if (window.location.search.includes("show=")) window.history.replaceState(null, "", "/actions");
  };
  const listing = show !== "today";

  // The evening prompt links here with ?close=1.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("close") === "1") setClosing(true);
  }, []);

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
  // Today's three sit at the top and nowhere else on the page.
  const picks = useDayPicks(t);
  const pickIds = useMemo(() => new Set(picks.map((p) => p.id)), [picks]);

  // A task dragged onto the list (say, from the calendar) becomes "today, any time";
  // one of Today's three dragged down to the list leaves the three.
  const todayDrop = useTaskDrop((item) => void (pickIds.has(item.id) ? dropOutOfThree(item) : moveTask(item, onDay(day), `Moved to ${dayHeading(day)}`)),
    { ignoreOwn: (item) => !pickIds.has(item.id), touch: isToday });
  const overdueAll = useMemo(
    () => items.filter((i) => !i.done_at && i.due_date && i.due_date < t),
    [items, t],
  );
  const todayAll = useMemo(
    () => items.filter((i) => !i.done_at && i.due_date === t),
    [items, t],
  );
  const overdue = overdueAll.filter((i) => !pickIds.has(i.id));
  const todayItems = todayAll.filter((i) => !pickIds.has(i.id));
  const openPicks = picks.filter((p) => !p.done_at);

  const inboxCount = useMemo(() => items.filter(isInbox).length, [items]);
  const busyDays = useMemo(() => new Set(items.flatMap((i) => i.due_date ? [i.due_date] : [])), [items]);
  // Another day shows only what is planned on it; today also shows overdue tasks and Today's three.
  const dayItems = useMemo(() => isToday ? todayItems : items.filter((i) => !i.done_at && i.due_date === day), [isToday, todayItems, items, day]);
  const timed = dayItems.filter((item) => item.due_time).sort((a, b) => a.due_time!.localeCompare(b.due_time!));
  const anytime = dayItems.filter((item) => !item.due_time);
  const pullToToday = (item: Item) => moveTask(item, onDay(t), "Moved to Today");
  const sections = !isToday ? (
    groupMode === "area" || past ? [{ label: past ? "Not done" : "Planned", tasks: [...timed, ...anytime] }]
      : [{ label: "Timed", tasks: timed }, { label: "Anytime", tasks: anytime }]
  ) : groupMode === "area" ? [
    { label: "Overdue", tasks: overdue },
    { label: "Today", tasks: [...timed, ...anytime] },
  ] : [
    { label: "Overdue", tasks: overdue },
    { label: "Timed", tasks: timed },
    { label: "Anytime", tasks: anytime },
  ];

  async function addQuickTask(e: React.FormEvent) {
    e.preventDefault();
    const title = quickText.trim();
    if (!title) return;
    if (await addTasks({ title, due_date: day })) setQuickText("");
  }

  return (
    <div ref={pane.ref} style={pane.gridStyle} className={`-mx-4 -mt-4 flex flex-col bg-bg md:-m-8 lg:grid lg:h-[calc(100dvh-64px)] lg:grid-cols-[520px_minmax(0,1fr)] lg:overflow-hidden ${pane.gridClass}`}>
      {/* Left pane: greeting, counts, and today's tasks */}
      <section style={pane.listStyle} className="flex min-h-0 flex-col">
        <div className="space-y-4 px-4 pb-2 pt-5 md:px-6 lg:pt-6">
          <TodaySummary inboxCount={inboxCount} openToday={todayAll.length} overdue={overdueAll.length} dateLabel={fmtFullDate(t)}
            title={<DaySwitcher day={day} onChange={setDay} busyDays={busyDays} />} showStats={isToday} />
          <TaskFilterBar items={items} filter={show} onChange={chooseShow} today={t} monday={weekStart(t)} areas={areas}
            areaId={areaId} roleId={roleId} onArea={setAreaId} onRole={setRoleId} />
          {!isToday && !listing && (
            <p className="text-sm text-muted" aria-live="polite">
              {fmtFullDate(day)} · {dayItems.length ? `${dayItems.length} open ${dayItems.length === 1 ? "task" : "tasks"}${fmtTotalMin(dayItems) ? ` · ${fmtTotalMin(dayItems)}` : ""}` : "nothing open"}
              {dayItems.length > 0 && <> · <span className="text-navy">Use <span className="hidden md:inline">Today</span><Sun className="inline size-3.5 align-[-2px] md:hidden" aria-label="the sun" /> on a task to pull it to today.</span></>}
            </p>
          )}
          <div className="lg:hidden">
            <Segmented full label="Today view" value={mobileTab} onChange={switchMobileTab}
              options={[["tasks", "Tasks"], ["calendar", "Calendar"]] as const} />
          </div>
        </div>

        <div id="today-tasks" {...todayDrop.props} className={`${mobileTab === "tasks" ? "block" : "hidden"} flex-1 overflow-y-auto px-4 pb-6 pt-3 md:px-6 lg:block data-[drop-over]:bg-primary-soft/50`}>
          <form
            onSubmit={addQuickTask}
            className="mb-5 hidden h-11 items-center gap-2.5 rounded-[var(--radius-control)] border border-line bg-white px-3 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 lg:flex"
          >
            <Plus className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <input
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              aria-label={isToday ? "Add a task for today" : `Add a task for ${dayHeading(day)}`}
              placeholder={isToday ? "Add a task for today" : `Add a task for ${dayHeading(day)}`}
              className="w-full bg-transparent text-sm text-navy outline-none placeholder:text-muted"
            />
          </form>

          {listing ? (
            <TaskGroups items={items} filter={show as Exclude<TaskFilter, "today">} today={t} monday={weekStart(t)} areaId={areaId} roleId={roleId}
              areas={areas} onOpen={setOpenItem} activeId={openItem?.id} />
          ) : (
          <div className="space-y-5">
            {isToday && <div className="flex flex-wrap items-center justify-end gap-2">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setClosing(true)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-sm font-medium text-primary hover:bg-primary-soft">
                  <Moon className="size-4" aria-hidden="true" />End the day
                </button>
                <GroupToggle mode={groupMode} onChange={setGroupMode} />
              </div>
            </div>}
            {!isToday && dayItems.length > 0 && <div className="flex justify-end"><GroupToggle mode={groupMode} onChange={setGroupMode} /></div>}
            {isToday && <EndDayCard onOpen={() => setClosing(true)} />}
            {isToday && <DeckRing onPlay={() => setPlaying(true)} />}
            {isToday && <StartDay onPlayDeck={() => setPlaying(true)} />}
            {isToday && <TodayDisciplines />}
            {isToday && <TodayThree day={t} picks={picks} candidates={[...overdue, ...todayItems]} areas={areas} onOpen={setOpenItem} activeId={openItem?.id} />}
            {/* Grouped by area, today's tasks stay in time order (timed first) so the day can still be planned. */}
            {sections.filter(({ tasks }) => tasks.length > 0).map(({ label, tasks }) => (
              <section key={label} aria-label={label} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className={`text-[15px] font-semibold ${label === "Overdue" || label === "Not done" ? "text-danger" : "text-navy"}`}>{label}</h2>
                  <span className="text-xs text-muted">{fmtTotalMin(tasks)}</span>
                </div>
                <ItemList items={tasks} areas={areas} onOpen={setOpenItem} showDate={label === "Overdue"}
                  activeId={openItem?.id} grouped={groupMode === "area" && label !== "Overdue"}
                  {...(!isToday ? { scheduleLabel: "Today", scheduleIcon: Sun, onSchedule: pullToToday }
                    : label === "Overdue" ? { scheduleLabel: "Next week", onSchedule: (item: Item) => mutate(db().from("items").update({
                      due_date: nextMonday(t), block_id: null,
                    }).eq("id", item.id)) } : {})} />
              </section>
            ))}
            {isToday && !overdueAll.length && !todayAll.length && !picks.length && <p className="text-sm text-muted">No tasks planned for today.</p>}
            {!isToday && !dayItems.length && <p className="text-sm text-muted">{past ? `Nothing left open on ${dayHeading(day)}.` : `Nothing planned for ${dayHeading(day)} yet.`}</p>}
            {day <= t && <div id="completed-today"><CompletedTasks key={day} areas={areas} onOpen={setOpenItem} activeId={openItem?.id} day={day} /></div>}
          </div>
          )}
        </div>
      </section>

      {pane.divider}
      <DayCalendar onOpenItem={setOpenItem} anchor={day}
        className={`${mobileTab === "calendar" ? "flex" : "hidden"} h-[calc(100dvh-330px)] min-h-[460px] bg-white lg:flex lg:h-full lg:min-h-0`} />

      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
      <DeckPlayer open={playing} onClose={() => setPlaying(false)} />
      <EndDay open={closing} openItems={[...openPicks, ...overdue, ...todayItems]} onClose={() => {
        setClosing(false);
        if (window.location.search.includes("close=1")) window.history.replaceState(null, "", "/actions");
      }} />
    </div>
  );
}
