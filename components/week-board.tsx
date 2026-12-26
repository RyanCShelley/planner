"use client";

// Plan the days (Ryan, 2026-12-15): Monday to Sunday columns, no times. Drag a task from "Not scheduled" onto a
// day, or between days when things move. Each day shows its real meetings from Google Calendar (read only).

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useGoals, useProjects } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { fetchCalendarEvents, type TeamworkTask } from "@/lib/integrations";
import { INBOX, isSomeday, moveTask, onDay, taskDragProps, useTaskDrop } from "@/lib/task-moves";
import { projectIdOf } from "@/lib/tasks-view";
import { meetingCue, meetingsByDay } from "@/lib/week-board";
import { useFinePointer } from "@/lib/use-media-query";
import type { Area, Item } from "@/lib/types";

const TONE = { open: "bg-success-bg text-success", some: "bg-[#FFF6DB] text-[#7A5B00]", busy: "bg-danger-bg text-danger" };
const dayName = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short" });
};
const dayNum = (iso: string) => Number(iso.slice(8));
const rangeLabel = (monday: string) => {
  const f = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
  return `${f(monday)} to ${f(addDays(monday, 6))}`;
};
const toDay = (d: string) => ({ ...onDay(d), due_window: null, someday: false });

function Card({ item, area, sub, onOpen, rank }: { item: Item; area?: Area; sub?: string; onOpen: (i: Item) => void; rank?: number }) {
  const fine = useFinePointer();
  return (
    <li {...taskDragProps(item, fine)} data-task-row={item.id}
      className={`rounded-lg border border-line border-l-[3px] bg-white ${fine ? "cursor-grab active:cursor-grabbing" : ""}`}
      style={{ borderLeftColor: area ? `var(--area-${area.color})` : "var(--muted)" }}>
      <button type="button" onClick={() => onOpen(item)} className="block w-full min-w-0 break-words px-2 py-1.5 text-left text-[13px] leading-snug text-navy">
        {rank && <span className="mr-1 font-bold" aria-label={`Today's top 3, number ${rank}`}>#{rank}</span>}{item.title}
        {sub && <span className="block truncate text-[11px] text-muted" title={sub}>{sub}</span>}
      </button>
    </li>
  );
}

function Column({ label, name, onDrop, children, className = "", count, cue }: {
  label: React.ReactNode; name: string; onDrop: (item: Item) => void; children: React.ReactNode; className?: string; count: number;
  cue?: { text: string; tone: keyof typeof TONE } | null;
}) {
  const drop = useTaskDrop((item) => onDrop(item), { touch: true });
  return (
    <section aria-label={name} {...drop.props}
      className={`flex min-h-40 flex-col gap-1.5 rounded-xl border bg-white p-2 data-[drop-over]:border-dashed data-[drop-over]:border-primary data-[drop-over]:bg-primary-soft ${className}`}>
      <h3 className="flex items-baseline gap-1.5 border-b border-surface-muted px-1 pb-1.5 text-sm font-bold text-navy">
        {label}<span className="ml-auto text-[11px] font-semibold text-muted" title="Tasks">{count}</span>
      </h3>
      {cue && <span className={`self-start rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${TONE[cue.tone]}`}>
        <CalendarDays className="mr-1 inline size-3 align-[-1px]" aria-hidden="true" />{cue.text}</span>}
      {children}
    </section>
  );
}

export function WeekBoard({ monday: initial, items, areas, onOpen, ranks, teamwork }: {
  monday: string; items: Item[]; areas: Area[]; onOpen: (item: Item) => void; ranks?: Map<string, number>; teamwork?: TeamworkTask[] | null;
}) {
  const [monday, setMonday] = useState(initial);
  useEffect(() => setMonday(initial), [initial]);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(monday, i)), [monday]);
  const t = today();
  const { projects } = useProjects();
  const { goals } = useGoals();
  const [meetings, setMeetings] = useState<Map<string, number> | null>(null);
  useEffect(() => {
    let live = true;
    setMeetings(null);
    fetchCalendarEvents(days[0], days[6]).then((r) => live && setMeetings(r.connected ? meetingsByDay(r.events) : null), () => {});
    return () => { live = false; };
  }, [days]);

  const open = useMemo(() => items.filter((i) => !i.done_at && !i.maybe && !isSomeday(i)), [items]);
  const undated = open.filter((i) => !i.due_date);
  const overdue = open.filter((i) => i.due_date && i.due_date < t && i.due_date < days[0]);
  const projectName = (i: Item) => { const pid = projectIdOf(i, goals); return projects.find((p) => p.id === pid)?.title; };
  const groups = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const i of undated) { const k = projectName(i) ?? ""; m.set(k, [...(m.get(k) ?? []), i]); }
    return [...m].sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undated.map((i) => i.id + i.project_id).join(), projects, goals]);
  const areaOf = (i: Item) => areas.find((a) => a.id === i.area_id);
  const twOn = (d: string) => (teamwork ?? []).filter((x) => x.due === d);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted">Drag tasks onto a day. No times: just the day you&apos;ll do it.</p>
        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" aria-label="Previous week" onClick={() => setMonday(addDays(monday, -7))}
            className="grid size-9 place-items-center rounded-[var(--radius-control)] border border-line bg-white text-navy hover:bg-surface-muted"><ChevronLeft className="size-4" aria-hidden="true" /></button>
          <span className="min-w-32 text-center text-sm font-semibold text-navy" aria-live="polite">{rangeLabel(monday)}</span>
          <button type="button" aria-label="Next week" onClick={() => setMonday(addDays(monday, 7))}
            className="grid size-9 place-items-center rounded-[var(--radius-control)] border border-line bg-white text-navy hover:bg-surface-muted"><ChevronRight className="size-4" aria-hidden="true" /></button>
        </div>
      </div>
      <div className="grid gap-2 lg:grid-cols-[15rem_repeat(7,minmax(0,1fr))]">
        <Column label="Not scheduled" name="Not scheduled" count={undated.length + overdue.length} onDrop={(i) => void moveTask(i, { ...INBOX, due_window: null }, "Moved to Not scheduled")}
          className="bg-surface lg:max-h-[70vh] lg:overflow-y-auto">
          {overdue.length > 0 && <>
            <h4 className="px-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-danger">Overdue</h4>
            <ul className="space-y-1.5">{overdue.map((i) => <Card key={i.id} item={i} area={areaOf(i)} sub={projectName(i)} onOpen={onOpen} />)}</ul>
          </>}
          {groups.map(([name, list]) => (
            <div key={name || "none"}>
              <h4 className="px-1 pt-1 text-[10px] font-bold uppercase tracking-wider text-muted">{name || "Not in a project"}</h4>
              <ul className="mt-1 space-y-1.5">{list.map((i) => <Card key={i.id} item={i} area={areaOf(i)} sub={i.chunk ?? undefined} onOpen={onOpen} />)}</ul>
            </div>
          ))}
          {!undated.length && !overdue.length && <p className="px-1 text-xs text-muted">Everything has a day.</p>}
        </Column>
        {days.map((d) => {
          const list = open.filter((i) => i.due_date === d);
          const tw = twOn(d);
          return (
            <Column key={d} name={`${dayName(d)} ${dayNum(d)}`} count={list.length} onDrop={(i) => void moveTask(i, toDay(d), `Moved to ${dayName(d)}`)}
              className={`${d === t ? "border-primary shadow-[inset_0_0_0_1px_var(--primary)]" : "border-line"} ${dayName(d).startsWith("S") ? "bg-surface" : ""}`}
              label={<>{dayName(d)} <span className="font-medium text-muted">{dayNum(d)}</span></>}
              cue={meetings ? meetingCue(meetings.get(d) ?? 0) : null}>
              <ul className="space-y-1.5" aria-label={`Tasks on ${dayName(d)}`}>
                {list.map((i) => <Card key={i.id} item={i} area={areaOf(i)} sub={projectName(i)} onOpen={onOpen} rank={d === t ? ranks?.get(i.id) : undefined} />)}
              </ul>
              {tw.length > 0 && <ul className="space-y-1" aria-label={`Teamwork on ${dayName(d)}`}>
                {tw.map((x) => (
                  <li key={x.id} className="rounded-lg border border-[#C9D6E3] bg-[#E9EFF5] px-2 py-1 text-[12px] leading-snug text-navy">
                    <a href={x.url} target="_blank" rel="noreferrer" className="hover:underline">{x.name}</a>
                    <span className="block text-[10px] font-semibold text-[#34526E]">Teamwork · {x.project}</span>
                  </li>
                ))}
              </ul>}
            </Column>
          );
        })}
      </div>
    </div>
  );
}
