"use client";

import { useMemo, useState } from "react";
import { DayCalendar, fmtHours } from "@/components/day-calendar";
import { ItemSheet } from "@/components/item-sheet";
import { useBlocks } from "@/lib/data";
import { addDays } from "@/lib/dates";
import type { CalendarEvent } from "@/lib/integrations";
import { INBOX, moveTask, seedItem, taskDragProps, touchHoldProps, useTaskDrop } from "@/lib/task-moves";
import type { Area, Item, Project } from "@/lib/types";
import { useFinePointer, useTouch } from "@/lib/use-media-query";

/** A day's planned hours above this show in red. */
const DAY_LIMIT_MIN = 8 * 60;
const est = (i: Item) => i.est_min ?? 30;

/**
 * Weekly Review planning (Akiflow-style): the week's load, area and project chips to drag onto the calendar
 * as time slots, the unscheduled pile, and the shared calendar in Week view. Tasks drag into slots or times
 * and back to the pile; on iPhone a long press picks a task or chip up.
 */
export function WeekPlanner({ weekStart, meetings, areas, projects, items, pile, launch = false }: {
  weekStart: string;
  /** The week's meetings (already filtered to real meetings). */
  meetings: CalendarEvent[];
  areas: Area[];
  projects: Project[];
  items: Item[];
  /** Unscheduled work to plan. */
  pile: Item[];
  /** Step 11: the finished week, without the pile and chips. */
  launch?: boolean;
}) {
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const fine = useFinePointer();
  const touch = useTouch();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const { blocks } = useBlocks(days[0], days[6]);

  // Minutes per day: meetings, slots, and timed tasks outside slots.
  const load = useMemo(
    () =>
      days.map((d) => {
        const meet = meetings
          .filter((e) => !e.all_day && e.start && localDay(e.start) === d)
          .reduce((sum, e) => sum + Math.max(0, (new Date(e.end ?? e.start).getTime() - new Date(e.start).getTime()) / 60000), 0);
        const slots = blocks.filter((b) => b.date === d && b.start_time).reduce((sum, b) => sum + (b.length_min ?? 60), 0);
        const timed = items.filter((i) => !i.done_at && i.due_date === d && i.due_time && !i.block_id).reduce((sum, i) => sum + est(i), 0);
        return { d, meet, slots, timed, total: meet + slots + timed };
      }),
    [days, meetings, blocks, items],
  );
  const sum = (k: "meet" | "slots" | "timed") => load.reduce((s, l) => s + l[k], 0);
  const pileMin = pile.reduce((s, i) => s + est(i), 0);
  const over = load.filter((l) => l.total > DAY_LIMIT_MIN);

  const pileDrop = useTaskDrop((item) => void moveTask(item, INBOX, "Moved back to the pile"), {
    ignoreOwn: (item) => pile.some((p) => p.id === item.id),
    touch: true,
  });

  const groups = useMemo(() => {
    const byArea = new Map<string, Item[]>();
    for (const i of pile) byArea.set(i.area_id ?? "", [...(byArea.get(i.area_id ?? "") ?? []), i]);
    return [...byArea.entries()]
      .map(([id, list]) => ({ area: areas.find((a) => a.id === id), list }))
      .sort((a, b) => (a.area?.sort ?? 99) - (b.area?.sort ?? 99));
  }, [pile, areas]);

  const activeProjects = projects.filter((p) => p.status !== "done");
  const maxDay = Math.max(DAY_LIMIT_MIN + 60, ...load.map((l) => l.total));

  const loadCard = (
    <div data-week-load className="rounded-xl border border-[var(--line)] bg-white p-3.5">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-[var(--navy)]">This week&apos;s load</h3>
        <span className="text-[11px] text-[var(--muted)]">Mon–Sun</span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <Stat label="Meetings" min={sum("meet")} />
        <Stat label="Slots" min={sum("slots")} />
        {launch ? <Stat label="Timed tasks" min={sum("timed")} /> : <Stat label="Pile left" min={pileMin} />}
      </div>
      <div className="relative mt-3 flex justify-between" aria-label="Planned hours per day">
        {load.map((l, i) => (
          <div key={l.d} className="text-center" title={`${fmtHours(l.meet)} meetings, ${fmtHours(l.slots)} slots, ${fmtHours(l.timed)} timed tasks`}>
            <div className="flex h-14 w-5 flex-col-reverse overflow-hidden rounded bg-[var(--surface-muted)]">
              <div style={{ height: `${(l.meet / maxDay) * 100}%` }} className="bg-[var(--sun-strong)]" />
              <div style={{ height: `${(l.slots / maxDay) * 100}%` }} className="bg-[var(--primary)]" />
              <div style={{ height: `${(l.timed / maxDay) * 100}%` }} className="bg-[var(--line-strong)]" />
            </div>
            <div className="mt-0.5 text-[10px] text-[var(--muted)]">{"MTWTFSS"[i]}</div>
            <div className={`text-[10px] ${l.total > DAY_LIMIT_MIN ? "font-bold text-[var(--danger)]" : "text-[var(--muted)]"}`}>{fmtHours(l.total)}</div>
          </div>
        ))}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-[var(--danger)] opacity-60"
          style={{ top: `${56 - (DAY_LIMIT_MIN / maxDay) * 56}px` }} />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-2.5 text-[10.5px] text-[var(--muted)]">
        <span><Dot color="var(--sun-strong)" /> Meetings</span>
        <span><Dot color="var(--primary)" /> Slots</span>
        <span><Dot color="var(--line-strong)" /> Timed tasks</span>
        <span className="ml-auto">- - 8h day</span>
      </div>
      {over.length > 0 && (
        <p className="mt-2 rounded-md bg-[var(--danger-bg)] px-2 py-1 text-[11.5px] text-[var(--danger)]">
          {over.map((l) => `${dayName(l.d)} is ${fmtHours(l.total)}`).join(", ")}. Over your 8h day.
        </p>
      )}
    </div>
  );

  const chip = (key: string, name: string, color: string, area_id: string | null, project_id: string | null) => {
    const seed = seedItem({ name, area_id, project_id });
    return (
      <span key={key} data-slot-chip={name} {...taskDragProps(seed, fine)} {...touchHoldProps(seed, touch)}
        className="inline-flex cursor-grab select-none items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--line)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--navy)] [-webkit-touch-callout:none] active:cursor-grabbing data-[touch-dragging]:opacity-40">
        <Dot color={color} /> {name}
      </span>
    );
  };

  const slotsCard = (
    <div className="rounded-xl border border-[var(--line)] bg-white p-3.5">
      <h3 className="text-sm font-semibold text-[var(--navy)]">Create time slots</h3>
      <p className="mb-2 mt-0.5 text-[11.5px] text-[var(--muted)]">
        {touch ? "Hold an area or project, then drag it onto the calendar." : "Drag an area or project onto the calendar."} Then drag tasks into the slot.
      </p>
      <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">Areas</div>
      <div className="flex flex-wrap gap-1.5">{areas.map((a) => chip(a.id, a.name, `var(--area-${a.color})`, a.id, null))}</div>
      {activeProjects.length > 0 && (
        <>
          <div className="mb-1 mt-2.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">Projects</div>
          <div className="flex flex-wrap gap-1.5">
            {activeProjects.map((p) => {
              const area = areas.find((a) => a.id === p.area_id);
              return chip(p.id, p.title, area ? `var(--area-${area.color})` : "var(--muted)", p.area_id, p.id);
            })}
          </div>
        </>
      )}
    </div>
  );

  const pileCard = (
    <div data-pile {...pileDrop.props}
      className="min-h-24 flex-1 overflow-y-auto rounded-xl border border-[var(--line)] bg-white p-3.5 data-[drop-over]:border-dashed data-[drop-over]:border-[var(--primary)] data-[drop-over]:bg-[var(--primary-soft)] max-xl:max-h-80">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-[var(--navy)]">
          Unscheduled pile <span className="font-medium text-[var(--muted)]">{pile.length}</span>
        </h3>
        <span className="text-[11px] text-[var(--muted)]">{fmtHours(pileMin)}</span>
      </div>
      <p className="mt-0.5 text-[11px] text-[var(--muted)]">
        {touch ? "Hold a task, then drag it onto the calendar." : "Drag into a slot or a time."} Drag back here to unschedule.
      </p>
      {pile.length === 0 && <p className="mt-3 text-xs text-[var(--muted)]">All actions scheduled.</p>}
      {groups.map(({ area, list }) => (
        <div key={area?.id ?? "none"} className="mt-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--navy)]">
            <Dot color={area ? `var(--area-${area.color})` : "var(--muted)"} /> {area?.name ?? "No area"}
            <span className="ml-auto text-[11px] font-medium text-[var(--muted)]">{list.length}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            {list.map((i) => (
              <button key={i.id} type="button" data-pile-task={i.id} {...taskDragProps(i, fine)} {...touchHoldProps(i, touch)}
                onClick={() => setOpenItem(i)}
                className={`flex w-full items-center gap-2 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-left text-[12.5px] font-medium text-[var(--text)] hover:border-[var(--primary)] data-[touch-dragging]:opacity-40 ${fine ? "cursor-grab active:cursor-grabbing" : "select-none [-webkit-touch-callout:none]"}`}>
                <span className="min-w-0 flex-1 truncate">{i.title}</span>
                <span className="shrink-0 rounded bg-[var(--surface-muted)] px-1.5 text-[11px] text-[var(--muted)]">{est(i) < 60 ? `${est(i)}m` : fmtHours(est(i))}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <>
      <div className="grid gap-3.5 xl:grid-cols-[272px_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3 xl:h-[780px]">
          {loadCard}
          {!launch && pileCard}
          {!launch && slotsCard}
        </div>
        <DayCalendar week anchor={weekStart} onOpenItem={setOpenItem}
          className="flex h-[640px] min-h-0 min-w-0 overflow-hidden rounded-xl border border-[var(--line)] xl:h-[780px]" />
      </div>
      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
    </>
  );
}

function Stat({ label, min }: { label: string; min: number }) {
  return (
    <div>
      <div className="text-lg font-bold leading-tight text-[var(--navy)]">{fmtHours(min)}</div>
      <div className="text-[11px] text-[var(--muted)]">{label}</div>
    </div>
  );
}

const Dot = ({ color }: { color: string }) => <span aria-hidden className="inline-block size-2 shrink-0 rounded-full" style={{ background: color }} />;

/** The local calendar day of an instant. */
function localDay(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dayName(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long" });
}
