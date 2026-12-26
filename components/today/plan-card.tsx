"use client";

// Today's personal feed cards: Today's Tasks (Teamwork + Personal with collapsible Late pill) and Calendar.

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { Calendar, ChevronDown, ChevronRight, ListChecks, Plus, X } from "lucide-react";
import { addTasks } from "@/lib/auto-area";
import { fmtTime, toHours } from "@/lib/blocks";
import { completeItem, db, mutate, openAskHelm, useBatches, useGoals, useProjects, useTeamworkConnection } from "@/lib/data";
import { replanMyDay } from "@/lib/helm-chat";
import { EventSheet } from "@/components/event-sheet";
import type { CalendarEvent } from "@/lib/integrations";
import { fmtFullDate } from "@/lib/fmt";
import { notify } from "@/lib/task-moves";
import { useMainTitles, useSubtasks, type Subtask } from "@/lib/subtasks";
import { projectIdOf } from "@/lib/tasks-view";
import type { Item } from "@/lib/types";
import { SubtaskCount, SubtaskList, useUnfold } from "../subtask-list";
import { SendToTeamwork } from "../send-to-teamwork";
import { useMobileDialog } from "../use-mobile-dialog";

const pill = "min-h-8 shrink-0 rounded-full px-3 text-xs font-semibold";
const h3 = "text-[13px] font-bold text-navy";

/** Taken out of the Teamwork group: it stays in Helm as his own task. */
export async function removeFromTeamwork(item: Item, day: string) {
  const work = (on: boolean) => mutate(db().from("items").update({ work: on }).eq("id", item.id), "items");
  if (await work(false))
    notify({ message: item.due_date && item.due_date <= day ? "Moved to Personal" : "Kept in Tasks as your own", undo: () => void work(true) });
}

function TaskRow({ item, day, onOpen, subtasks = [], tag, children }: {
  item: Item; day: string; onOpen: (i: Item) => void; subtasks?: Subtask[]; tag?: string; children?: React.ReactNode;
}) {
  // A subtask due by itself today must not hide behind a folded main task.
  const fold = useUnfold(subtasks.some((s) => !s.done_at && !!s.due_date && s.due_date <= day));
  const [checked, setChecked] = useState(false);
  const late = !!item.due_date && item.due_date < day;
  const when = late ? `Late · ${fmtFullDate(item.due_date!)}` : item.due_date && item.due_date > day ? fmtFullDate(item.due_date) : item.due_time ? fmtTime(toHours(item.due_time)) : null;
  async function finish() {
    setChecked(true);
    try {
      await completeItem(item.id);
    } catch {
      // completeItem already shows the error toast.
    } finally {
      setChecked(false);
    }
  }
  return (
    <li className="border-b border-line/70 py-1 last:border-0">
      <div className="flex min-h-12 items-center gap-1.5">
        <button type="button" role="checkbox" aria-checked={checked} aria-label={`Complete ${item.title}`} onClick={() => void finish()} className="-ml-3 grid size-11 shrink-0 place-items-center">
          <span className={`size-[19px] rounded-full border-[1.5px] ${checked ? "border-primary bg-primary" : "border-line-strong hover:border-primary"}`} />
        </button>
        <div className="min-w-0 flex-1 py-1">
          <button type="button" onClick={() => onOpen(item)} className="block w-full text-left">
            <span className="line-clamp-3 break-words text-[13.5px] font-medium leading-snug text-navy md:text-sm">{item.title}</span>
            {(tag || when) && (
              <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] text-muted">
                {when && <span className={`shrink-0 ${late ? "font-semibold text-danger" : ""}`}>{when}</span>}
                {tag && <span className="min-w-0 truncate rounded-md bg-surface-muted px-1.5 py-0.5 font-medium text-navy/80">{tag}</span>}
              </span>
            )}
          </button>
          {subtasks.length > 0 && <SubtaskCount subtasks={subtasks} open={fold.open} onToggle={() => fold.setOpen(!fold.open)} title={item.title} />}
        </div>
        {children}
      </div>
      {fold.open && <SubtaskList main={item} subtasks={subtasks} onOpen={onOpen} adding={fold.adding} onAdding={fold.setAdding} />}
    </li>
  );
}

function AddTask({ day }: { day: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const input = useRef<HTMLInputElement>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const text = title.trim();
    if (!text) return setOpen(false);
    setTitle("");
    input.current?.focus();
    if (!(await addTasks({ title: text, due_date: day }))) setTitle((now) => now || text);
  }
  if (!open)
    return (
      <div className="mt-2 flex items-center justify-between border-t border-line/70 pt-2">
        <button type="button" onClick={() => setOpen(true)} className="-ml-1 inline-flex min-h-10 items-center gap-1.5 px-1 text-[13px] font-semibold text-primary">
          <Plus className="size-4" aria-hidden="true" />Add a task
        </button>
        <button
          type="button"
          onClick={() => { void replanMyDay(); openAskHelm(); }}
          className="text-xs font-medium text-muted hover:text-navy"
        >
          Ask Pilot to plan →
        </button>
      </div>
    );
  return (
    <form onSubmit={save} className="mt-2.5 flex items-center gap-2 border-t border-line/70 pt-2.5">
      <input ref={input} autoFocus value={title} maxLength={500} onChange={(e) => setTitle(e.target.value)} aria-label="New task for today" placeholder="Add a task for today"
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
        className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-base text-navy outline-none focus:border-primary md:text-sm" />
      <button type="submit" disabled={!title.trim()} className="h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-40">Add</button>
      <button type="button" onClick={() => setOpen(false)} aria-label="Stop adding" className="grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-surface-muted"><X className="size-4" aria-hidden="true" /></button>
    </form>
  );
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

const CALENDAR_HIDDEN = "helm:today:calendar-hidden";

/** Feed Card 1: Today's Tasks (Teamwork queue + Personal tasks with Late pill). */
export function PlanCard({ day, teamwork, personal, counts, onOpen }: {
  day: string; teamwork: Item[]; personal: Item[]; counts: string; onOpen: (i: Item) => void;
}) {
  const [moving, setMoving] = useState<Item | null>(null);
  const [showLate, setShowLate] = useState(false);
  const subtasks = useSubtasks();
  const mainTitles = useMainTitles();
  const { projects } = useProjects();
  const { goals } = useGoals();
  const { batches } = useBatches();
  const lateTasks = personal.filter((i) => Boolean(i.due_date) && i.due_date! < day);
  const dueToday = personal.filter((i) => !i.due_date || i.due_date >= day);
  const tagOf = (item: Item) => {
    const mainTitle = mainTitles.get(item.id);
    if (mainTitle) return `Part of ${mainTitle}`;
    const pid = projectIdOf(item, goals);
    return projects.find((p) => p.id === pid)?.title ?? batches.find((b) => b.id === item.batch_id)?.name;
  };

  return (
    <section aria-labelledby="today-plan" className="rounded-[18px] border border-line bg-white px-4 pb-3 pt-4 shadow-[0_1px_2px_rgba(16,35,55,0.03)] md:px-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
            <ListChecks className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="today-plan" className="text-[14.5px] font-bold leading-tight text-navy">Today&apos;s Tasks</h2>
            {counts && <p className="truncate text-[11.5px] text-muted">{counts}</p>}
          </div>
        </div>
        <Link href="/actions" className="shrink-0 text-xs font-semibold text-primary hover:underline">
          All tasks
        </Link>
      </div>

      {teamwork.length > 0 && (
        <section aria-labelledby="plan-teamwork" className="mb-3 border-b border-line pb-2">
          <div className="flex items-baseline justify-between gap-2">
            <h3 id="plan-teamwork" className={h3}>Teamwork</h3>
            <span className="text-[11px] text-muted">{teamwork.length} to move</span>
          </div>
          <ul>
            {teamwork.map((i) => (
              <TaskRow key={i.id} item={i} day={day} onOpen={onOpen} subtasks={subtasks.get(i.id)} tag={tagOf(i)}>
                <button type="button" onClick={() => setMoving(i)} aria-label={`Move ${i.title} to Teamwork`} className={`${pill} bg-primary-soft text-primary hover:bg-[#D8E6F8]`}>Move</button>
                <button type="button" onClick={() => void removeFromTeamwork(i, day)} aria-label={`Remove ${i.title} from Teamwork`} className={`${pill} -mr-1 border border-line text-muted hover:text-navy`}>Remove</button>
              </TaskRow>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="plan-personal">
        <div className="flex items-center justify-between gap-2">
          <h3 id="plan-personal" className={h3}>Personal</h3>
          {lateTasks.length > 0 && (
            <button
              type="button"
              onClick={() => setShowLate((v) => !v)}
              aria-expanded={showLate}
              className="inline-flex h-7 items-center gap-1 rounded-full bg-danger/10 px-2.5 text-xs font-semibold text-danger hover:bg-danger/15"
            >
              {showLate ? <ChevronDown className="size-3.5" aria-hidden="true" /> : <ChevronRight className="size-3.5" aria-hidden="true" />}
              Late ({lateTasks.length})
            </button>
          )}
        </div>
        {dueToday.length === 0 && lateTasks.length === 0 ? (
          <p className="py-2 text-[13px] text-muted">Nothing left for today.</p>
        ) : (
          <>
            {dueToday.length > 0 ? (
              <ul>{dueToday.map((i) => <TaskRow key={i.id} item={i} day={day} onOpen={onOpen} subtasks={subtasks.get(i.id)} tag={tagOf(i)} />)}</ul>
            ) : (
              <p className="py-2 text-[13px] text-muted">Nothing due today. {lateTasks.length} overdue tucked above.</p>
            )}
            {showLate && lateTasks.length > 0 && (
              <div className="mt-1 rounded-xl border border-danger/20 bg-danger/[0.03] px-3 py-1">
                <p className="pt-1 text-[10px] font-bold uppercase tracking-[0.08em] text-danger">Overdue</p>
                <ul>{lateTasks.map((i) => <TaskRow key={i.id} item={i} day={day} onOpen={onOpen} subtasks={subtasks.get(i.id)} tag={tagOf(i)} />)}</ul>
              </div>
            )}
          </>
        )}
        <AddTask day={day} />
      </section>

      {moving && <MoveSheet item={moving} onClose={() => setMoving(null)} />}
    </section>
  );
}

/** Feed Card: Today's Calendar (standalone feed card with persistent Hide/Show). */
export function CalendarFeedCard({ events, connected }: { events: CalendarEvent[] | null; connected: boolean }) {
  const [picked, setPicked] = useState<CalendarEvent | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(() => typeof window === "undefined" || window.localStorage.getItem(CALENDAR_HIDDEN) !== "1");
  const foldCalendar = (open: boolean) => {
    setCalendarOpen(open);
    if (typeof window !== "undefined") window.localStorage.setItem(CALENDAR_HIDDEN, open ? "0" : "1");
  };

  return (
    <section aria-labelledby="plan-calendar" className="rounded-[18px] border border-line bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(16,35,55,0.03)] md:px-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-reflection-bg text-reflection">
            <Calendar className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="plan-calendar" className="text-[14.5px] font-bold leading-tight text-navy">Calendar</h2>
            <p className="truncate text-[11.5px] text-muted">
              {events === null
                ? "Reading today's schedule…"
                : !connected
                  ? "Not connected"
                  : events.length === 0
                    ? "Clear schedule today"
                    : `Today only · ${events.length} ${events.length === 1 ? "event" : "events"}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-expanded={calendarOpen}
          aria-label={calendarOpen ? "Hide the calendar" : "Show the calendar"}
          onClick={() => foldCalendar(!calendarOpen)}
          className="-my-2 -mr-2 min-h-11 px-2 text-xs font-semibold text-primary hover:underline"
        >
          {calendarOpen ? "Hide" : "Show"}
        </button>
      </div>

      {!calendarOpen ? null : events === null ? (
        <p className="mt-2 text-[13px] text-muted">Reading your calendar…</p>
      ) : !connected ? (
        <p className="mt-2 text-[13px] text-muted">
          <Link href="/settings#connections" className="font-semibold text-primary underline">Connect Google Calendar</Link> to see today&apos;s events.
        </p>
      ) : events.length === 0 ? (
        <p className="mt-2 text-[13px] text-muted">No meetings or timed events today.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {events.map((e) => {
            const past = Date.parse(e.end) < Date.now();
            return (
              <li
                key={e.id}
              >
                <button type="button" aria-haspopup="dialog" onClick={() => setPicked(e)}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-xl bg-bg px-3 py-2 text-left hover:bg-primary-soft ${past ? "opacity-55" : ""}`}>
                  <span className="w-[62px] shrink-0 text-xs font-bold text-primary">{clock(e.start)}</span>
                  <span className="min-w-0 break-words text-[13.5px] font-medium text-navy">{e.title}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <EventSheet event={picked} onClose={() => setPicked(null)} />
    </section>
  );
}

/** Pick the Teamwork project and task list. */
export function MoveSheet({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const { settings, loading } = useTeamworkConnection();
  const id = useId();
  const { ref, error } = useMobileDialog(!!item, { onClose });
  if (!item) return null;
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-x-0 bottom-[var(--sheet-bottom,0px)] top-auto m-0 max-h-[var(--sheet-height,90dvh)] w-full max-w-none overflow-y-auto rounded-t-3xl bg-white p-0 text-text shadow-2xl backdrop:bg-navy/40 md:inset-0 md:m-auto md:h-fit md:w-[26rem] md:rounded-3xl">
      <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={id} className="text-lg font-bold text-navy">Move to Teamwork</h2>
            <p className="break-words text-sm text-muted">{item.title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-muted"><X className="size-5" aria-hidden="true" /></button>
        </div>
        {error && <p role="alert" className="mb-2 text-sm text-danger">{error}</p>}
        {item.attachment_count ? <p className="text-sm text-navy">This task has files, and Teamwork wouldn&apos;t get them. Open the task and remove the files first, or add it to Teamwork yourself.</p>
          : loading ? null
          : settings ? <SendToTeamwork item={item} onSent={onClose} onCancel={onClose} />
          : <p className="text-sm text-navy">Teamwork isn&apos;t connected yet. <Link href="/settings#teamwork" className="font-semibold text-primary underline">Connect it in Settings</Link>.</p>}
      </div>
    </dialog>
  );
}
