"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarClock, CalendarDays, MoreHorizontal, Paperclip, Trash2, type LucideIcon } from "lucide-react";
import type { Area, AreaRole, Goal, Item } from "@/lib/types";
import { canStack, deleteTask, dragFromRow, moveTask, quickMoves, stackTask, startTouchDrag, taskDragProps, touchDragAvailable, unstackTask, useTaskDrop } from "@/lib/task-moves";
import { whenOf, windowLabel } from "@/lib/when";
import { SchedulePicker } from "./schedule-picker";
import { useFinePointer, useTouch } from "@/lib/use-media-query";
import { fmtLen, fmtTime, toHours } from "@/lib/blocks";
import { dayLabel, today, toISO } from "@/lib/dates";
import { completeItem, undoItemCompletion, useAreaRoles, useCompletedItems, useGoals } from "@/lib/data";
import { AreaBadge, AreaPill, groupByArea } from "./area-badge";

type Select = { selected: Set<string>; toggle: (id: string) => void };
type RowProps = {
  item: Item;
  areas: Area[];
  onOpen: (item: Item) => void;
  select?: Select;
  onSchedule?: (item: Item) => Promise<boolean>;
  scheduleLabel?: string;
  /** Shown instead of the label on a phone, where the row is narrow. */
  scheduleIcon?: LucideIcon;
  showDate?: boolean;
  /** The task open in the details panel, shown as selected. */
  activeId?: string | null;
  /** A group heading already names the area, so the row leaves it out. */
  hideArea?: boolean;
  /** The goal this task serves, shown on a second line. */
  goal?: Goal;
  /** Drop another task on this row to stack it under this one (Loom, 2026-12-07). */
  stackable?: boolean;
  /** Which dragged tasks may be stacked here (Today leaves Today's three out, so a pick can be dragged back to the list). */
  stackFilter?: (item: Item) => boolean;
  /** Whether a task has subtasks (those can't be stacked under another). */
  hasSubtasks?: (id: string) => boolean;
  /** Drawn indented under its main task. */
  sub?: boolean;
  /** Open subtasks under this main task, for the count. */
  subCount?: number;
  /** The role within the area this task serves, shown in the area pill. */
  role?: AreaRole;
};

export function ItemRow({ item, areas, onOpen, select, onSchedule, scheduleLabel = "Today", scheduleIcon: ScheduleIcon, activeId, hideArea, goal, role,
  stackable, stackFilter, hasSubtasks, sub, subCount = 0, showDate: showDateProp = true }: RowProps) {
  // A subtask rides on its main task's day and time, so its row doesn't repeat them.
  const showDate = showDateProp && !sub;
  const showTime = !sub;
  const [busy, setBusy] = useState<"complete" | "schedule" | null>(null);
  const metadataId = useId();
  const itemArea = areas.find((candidate) => candidate.id === item.area_id);
  const area = hideArea && !role ? undefined : itemArea;
  const active = activeId === item.id;
  const goalArea = goal && areas.find((candidate) => candidate.id === goal.area_id);
  const overdue = !item.done_at && item.due_date && item.due_date < today();
  const hasMetadata = !!(subCount || item.chunk || item.done_at || (showTime && item.due_time) || (showDate && item.due_date) || item.est_min || item.repeat !== "never" || item.must || item.attachment_count);

  async function act(kind: "complete" | "schedule", action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(kind);
    try {
      await action();
    } catch {
      // Completion errors are reported by the data layer.
    } finally {
      setBusy(null);
    }
  }

  // Mac: drag the row onto the calendar, Inbox, Today or an area. iPhone: swipe right to schedule, left to delete,
  // and on a page with somewhere to drop it (Today's three), hold the row to pick it up and drag it.
  const fine = useFinePointer();
  const touch = useTouch();
  const movable = !select && !item.done_at;
  const [scheduling, setScheduling] = useState(false);
  const { dx, swipeProps } = useSwipe(movable && touch, {
    right: () => setScheduling(true),
    left: () => deleteTask(item),
    hold: (x, y, row) => startTouchDrag(item, row, x, y),
  });

  // Drop a task on this row (Mac drag, or iPhone hold-and-drag) to stack it under this one.
  const stackOn = !!stackable && movable && !item.parent_id;
  // Only a row dragged from a list stacks; a calendar chip dropped on the list still just moves there.
  const accepts = (dropped: Item) => dragFromRow() && canStack(dropped, item, hasSubtasks?.(dropped.id)) && (stackFilter?.(dropped) ?? true);
  const stack = useTaskDrop((dropped) => void stackTask(dropped, item), { ignoreOwn: true, touch: stackOn, accepts });
  const stackProps = stackOn ? stack.props : {};

  return (
    <li aria-current={active ? "true" : undefined} {...taskDragProps(item, movable && fine)} data-task-row={item.id} {...stackProps}
      className={`relative first:rounded-t-xl last:rounded-b-xl data-[touch-dragging]:opacity-40 data-[drop-over]:z-10 data-[drop-over]:bg-primary-soft data-[drop-over]:shadow-[inset_0_0_0_2px_var(--primary)] ${sub ? "pl-6 sm:pl-8" : ""} ${dx ? "overflow-hidden" : ""} ${movable && fine ? "cursor-grab active:cursor-grabbing" : ""} ${movable && touch ? "select-none [-webkit-touch-callout:none]" : ""}`}>
      {dx !== 0 && (
        <div aria-hidden="true" className={`absolute inset-0 flex items-center px-5 text-sm font-semibold text-white ${dx > 0 ? "justify-start bg-primary" : "justify-end bg-danger"}`}>
          {dx > 0
            ? <span className="flex items-center gap-2"><CalendarClock className="size-4" />Schedule</span>
            : <span className="flex items-center gap-2">Delete<Trash2 className="size-4" /></span>}
        </div>
      )}
      <div {...swipeProps} style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        className={`group relative flex min-h-11 touch-pan-y items-center gap-1 px-1 sm:px-2 md:min-h-10 ${dx ? (active ? "" : "bg-surface") : "transition-transform"} ${active ? "bg-primary-soft shadow-[inset_3px_0_0_var(--primary)]" : "hover:bg-surface-muted/60"}`}>
      {sub && <span aria-hidden="true" className="absolute left-3 top-0 h-1/2 w-2 rounded-bl-md border-b border-l border-line-strong sm:left-4" />}
      {stack.over && stackOn && (
        <span className="pointer-events-none absolute -top-2.5 right-3 z-10 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-white">Stack under this</span>
      )}
      <label className="grid size-11 shrink-0 cursor-pointer place-items-center md:size-9">
        <input
          type="checkbox"
          checked={select ? select.selected.has(item.id) : busy === "complete" || !!item.done_at}
          disabled={!select && !!busy}
          onChange={() => select ? select.toggle(item.id) : void act("complete", () => item.done_at ? undoItemCompletion(item.id) : completeItem(item.id))}
          aria-label={select ? `Select ${item.title}` : item.done_at ? `Reopen ${item.title}` : `Mark ${item.title} complete`}
          className="size-[18px] cursor-pointer accent-[var(--primary)]"
        />
      </label>
      <button type="button" onClick={() => onOpen(item)} aria-label={item.title} aria-describedby={[area && `${metadataId}-area`, goal && `${metadataId}-goal`, hasMetadata && metadataId].filter(Boolean).join(" ") || undefined}
        className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-left md:min-h-10 md:py-1">
        {/* iPhone: details always sit on a second line. Mac: they drop there only when the row is too narrow for the title. */}
        <span className={`line-clamp-2 min-w-[min(100%,12rem)] flex-1 break-words text-sm md:line-clamp-1 ${hasMetadata || goal || area ? "max-md:basis-full" : ""} ${item.done_at ? "text-muted line-through" : "text-text"}`}>
          {item.title}{item.must && <span aria-hidden="true" className="ml-1 text-area-amber">★</span>}
        </span>
        {(hasMetadata || goal || area) && <span className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1">
        {(hasMetadata || goal) && (
          <span className="flex min-w-0 max-w-full items-center gap-2 text-xs text-muted">
            {goal && (
              <span id={`${metadataId}-goal`} title={goal.goal} className="hidden min-w-0 max-w-40 items-center gap-1 lg:inline-flex">
                <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: goalArea ? `var(--area-${goalArea.color})` : "var(--muted)" }} />
                <span className="sr-only">Toward goal:</span>
                <span className="truncate">{goal.goal}</span>
              </span>
            )}
            {hasMetadata && (
              <span id={metadataId} className="flex min-w-0 items-center gap-2 whitespace-nowrap">
                {item.must && <span className="sr-only">Must do</span>}
                {subCount > 0 && (
                  <span className="rounded-md bg-primary-soft px-1.5 py-0.5 text-[11px] font-medium text-primary">{subCount} {subCount === 1 ? "subtask" : "subtasks"}</span>
                )}
                {item.chunk && (
                  <span title={`Chunk: ${item.chunk}`} className="min-w-0 max-w-28 truncate rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] font-medium text-navy">
                    <span className="sr-only">Chunk: </span>{item.chunk}
                  </span>
                )}
                {item.done_at && <span>Completed · {dayLabel(toISO(new Date(item.done_at)))}</span>}
                {showDate && !item.done_at && item.due_date && <span className={overdue ? "font-medium text-danger" : ""}>{item.due_window ? windowLabel(item.due_window, item.due_date) : dayLabel(item.due_date)}</span>}
                {showTime && !item.done_at && item.due_time && <span className="font-semibold text-primary">{fmtTime(toHours(item.due_time))}</span>}
                {item.est_min ? <span>{fmtLen(item.est_min)}</span> : null}
                {item.repeat !== "never" && <span title="Repeats"><span aria-hidden="true">↻</span><span className="sr-only">Repeats</span></span>}
                {item.attachment_count ? (
                  <span title={`${item.attachment_count} attached`} className="inline-flex items-center gap-0.5">
                    <Paperclip className="size-3" aria-hidden="true" />{item.attachment_count}<span className="sr-only"> attached</span>
                  </span>
                ) : null}
              </span>
            )}
          </span>
        )}
        {area && <AreaPill area={area} role={role} roleOnly={hideArea} id={`${metadataId}-area`} />}
        </span>}
      </button>
      {onSchedule && (
        <button type="button" disabled={!!busy} onClick={() => void act("schedule", () => onSchedule(item))}
          aria-label={`${scheduleLabel} for ${item.title}`} title={`${scheduleLabel}`}
          className={`min-h-11 shrink-0 rounded-lg text-xs font-semibold text-button hover:bg-bg disabled:opacity-50 ${ScheduleIcon ? "grid w-9 place-items-center md:w-auto md:px-2" : "px-2"}`}>
          {ScheduleIcon && <ScheduleIcon className="size-[18px] md:hidden" aria-hidden="true" />}
          <span className={ScheduleIcon ? "hidden md:inline" : ""}>{scheduleLabel}</span>
        </button>
      )}
      {movable && <SchedulePopover item={item} />}
      {movable && <RowMenu item={item} />}
      </div>
      {scheduling && <ScheduleSheet item={item} onClose={() => setScheduling(false)} />}
    </li>
  );
}

const SWIPE_AT = 80; // px past which a released swipe acts
const SWIPE_MAX = 140;

const HOLD_MS = 450; // a still press this long picks the task up for dragging

/**
 * Horizontal swipe on a touch screen. The gesture only claims the touch once it is clearly sideways,
 * so vertical scrolling is untouched; a short swipe snaps back, and a swipe never also opens the task.
 * With `hold`, a press that stays still for HOLD_MS starts a drag instead.
 */
function useSwipe(enabled: boolean, on: { left: () => void; right: () => void; hold?: (x: number, y: number, row: HTMLElement) => void }) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; mode: "?" | "h" | "v" | "drag" } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const swiped = useRef(false);
  const dxRef = useRef(0);
  const set = (value: number) => {
    dxRef.current = value;
    setDx(value);
  };
  const suppressClick = () => {
    swiped.current = true;
    setTimeout(() => (swiped.current = false), 350);
  };
  if (!enabled) return { dx: 0, swipeProps: {} };
  return {
    dx,
    swipeProps: {
      onTouchStart: (event: React.TouchEvent) => {
        const touch = event.touches[0];
        clearTimeout(timer.current);
        const s = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY, mode: "?" as const } : null;
        start.current = s;
        const hold = on.hold;
        const row = (event.currentTarget as HTMLElement).closest("li");
        if (s && hold && row && touchDragAvailable()) timer.current = setTimeout(() => {
          if (start.current !== s || s.mode !== "?") return;
          start.current = { ...s, mode: "drag" };
          hold(s.x, s.y, row);
        }, HOLD_MS);
      },
      onTouchMove: (event: React.TouchEvent) => {
        const s = start.current;
        if (!s || s.mode === "drag") return;
        const touch = event.touches[0];
        const mx = touch.clientX - s.x;
        const my = touch.clientY - s.y;
        if (s.mode === "?") {
          if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my) * 1.5) s.mode = "h";
          else if (Math.abs(my) > 10) s.mode = "v";
          if (s.mode !== "?") clearTimeout(timer.current);
        }
        if (s.mode === "h") set(Math.max(-SWIPE_MAX, Math.min(SWIPE_MAX, mx)));
      },
      onTouchEnd: () => {
        clearTimeout(timer.current);
        const s = start.current;
        start.current = null;
        if (s?.mode === "drag") return suppressClick(); // the drag handles its own drop
        if (s?.mode !== "h") return;
        suppressClick();
        const final = dxRef.current;
        set(0);
        if (final >= SWIPE_AT) on.right();
        else if (final <= -SWIPE_AT) on.left();
      },
      onTouchCancel: () => {
        clearTimeout(timer.current);
        start.current = null;
        set(0);
      },
      onContextMenu: (event: React.MouseEvent) => {
        if (on.hold && touchDragAvailable()) event.preventDefault(); // a long press drags; no callout menu
      },
      onClickCapture: (event: React.MouseEvent) => {
        if (swiped.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
    },
  };
}

const menuItem = "flex min-h-10 w-full items-center rounded-[var(--radius-control)] px-3 text-left text-sm font-medium text-navy hover:bg-surface-muted focus-visible:bg-surface-muted";

/** The keyboard and mouse alternative to dragging: quick moves and delete. */
function RowMenu({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);
  const pick = (action: () => void) => {
    setOpen(false);
    action();
  };
  return (
    <div ref={ref} className="relative hidden shrink-0 md:block">
      <button type="button" aria-label={`Move ${item.title}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}
        className={`grid size-9 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-white hover:text-navy focus-visible:opacity-100 ${open ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label={`Move ${item.title}`}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            event.preventDefault();
            const items = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
            const index = items.indexOf(document.activeElement as HTMLElement);
            items[(index + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
          }}
          className="absolute right-0 top-full z-30 mt-1 grid min-w-44 rounded-[var(--radius-card)] border border-line bg-white p-1 shadow-[0_12px_32px_rgba(11,36,54,0.14)]">
          {item.parent_id && (
            <button type="button" role="menuitem" className={menuItem} onClick={() => pick(() => void unstackTask(item))}>Unstack</button>
          )}
          {quickMoves(item).map(({ label, patch }) => (
            <button key={label} type="button" role="menuitem" className={menuItem}
              onClick={() => pick(() => void moveTask(item, patch))}>{label}</button>
          ))}
          <div className="my-1 border-t border-line" />
          <button type="button" role="menuitem" className={`${menuItem} gap-2 text-danger`} onClick={() => pick(() => deleteTask(item))}>
            <Trash2 className="size-4" aria-hidden="true" />Delete
          </button>
        </div>
      )}
    </div>
  );
}

/** Mac: the calendar button on a row opens the schedule picker under it. */
function SchedulePopover({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative hidden shrink-0 md:block">
      <button type="button" aria-label={`Schedule ${item.title}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((value) => !value)}
        className={`grid size-9 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-white hover:text-navy focus-visible:opacity-100 ${open ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
        <CalendarDays className="size-4" aria-hidden="true" />
      </button>
      {open && (
        <div role="dialog" aria-label={`Schedule ${item.title}`}
          className="absolute right-0 top-full z-30 mt-1 w-80 rounded-[var(--radius-card)] shadow-[0_12px_32px_rgba(11,36,54,0.14)]">
          <SchedulePicker autoFocus value={whenOf(item)} onPick={(when) => { setOpen(false); void moveTask(item, when); }} />
        </div>
      )}
    </div>
  );
}

/** iPhone: the sheet a right swipe opens. */
function ScheduleSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={`Schedule ${item.title}`} onCancel={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="mb-0 mt-auto w-full max-w-none rounded-t-[var(--radius-panel)] bg-white p-0 backdrop:bg-[var(--navy)]/40 md:m-auto md:max-w-sm md:rounded-[var(--radius-panel)]">
      <div className="px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        <p className="mb-1 text-xs font-medium text-muted">Schedule</p>
        <p className="mb-3 line-clamp-2 break-words text-[15px] font-semibold text-navy">{item.title}</p>
        <SchedulePicker value={whenOf(item)} onPick={(when) => { onClose(); void moveTask(item, when); }} />
        <button type="button" onClick={onClose} className="mt-2 min-h-11 w-full text-sm font-medium text-muted">Cancel</button>
      </div>
    </dialog>
  );
}

export function ItemList({ items, empty, grouped, stackable, stackFilter, ...row }: {
  items: Item[];
  empty?: string;
  /** Rows take dropped tasks as subtasks; subtasks show indented under their main task either way. */
  stackable?: boolean;
  stackFilter?: (item: Item) => boolean;
  /** Show area headings (icon, color, name) with an Unassigned group last. */
  grouped?: boolean;
} & Omit<RowProps, "item" | "hideArea" | "goal">) {
  const { goals } = useGoals();
  const goalOf = (item: Item) => (item.goal_id ? goals.find((goal) => goal.id === item.goal_id) : undefined);
  const { roles } = useAreaRoles();
  const roleOf = (item: Item) => (item.role_id ? roles.find((role) => role.id === item.role_id) : undefined);
  // Subtasks sit under their main task when it is in this list; elsewhere they show on their own.
  const ids = new Set(items.map((i) => i.id));
  const subsOf = new Map<string, Item[]>();
  for (const i of items) if (i.parent_id && ids.has(i.parent_id)) subsOf.set(i.parent_id, [...(subsOf.get(i.parent_id) ?? []), i]);
  const tops = items.filter((i) => !(i.parent_id && ids.has(i.parent_id)));
  const hasSubtasks = (id: string) => subsOf.has(id) || items.some((i) => i.parent_id === id);
  const rows = (list: Item[], hide?: boolean) => list.flatMap((item) => [
    <ItemRow key={item.id} item={item} goal={goalOf(item)} role={roleOf(item)} {...row} hideArea={hide}
      stackable={stackable} stackFilter={stackFilter} hasSubtasks={hasSubtasks} subCount={(subsOf.get(item.id) ?? []).filter((s) => !s.done_at).length} />,
    ...(subsOf.get(item.id) ?? []).map((s) => (
      <ItemRow key={s.id} item={s} goal={goalOf(s)} role={roleOf(s)} {...row} hideArea={hide} sub />
    )),
  ]);
  if (!items.length) return <p className="px-1 py-6 text-sm text-muted">{empty ?? "Nothing here."}</p>;
  if (grouped) return (
    <div className="space-y-4">
      {groupByArea(tops, row.areas).map(({ key, area, items: groupItems }) => (
        <section key={key} aria-label={area?.name ?? "Unassigned"} className="space-y-1.5">
          <h3 className="flex items-center justify-between gap-2 px-1">
            {area ? <AreaBadge area={area} size="md" /> : <span className="text-sm font-medium text-muted">Unassigned</span>}
            <span className="text-xs text-muted">{groupItems.length}</span>
          </h3>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {rows(groupItems, true)}
          </ul>
        </section>
      ))}
    </div>
  );
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
      {rows(tops)}
    </ul>
  );
}

export function CompletedTasks({ areas, onOpen, todayOnly = false, day, activeId }: {
  areas: Area[];
  onOpen: (item: Item) => void;
  todayOnly?: boolean;
  /** One day's completed tasks ("YYYY-MM-DD"); wins over todayOnly. */
  day?: string;
  activeId?: string | null;
}) {
  const { items, loading } = useCompletedItems(day ?? todayOnly);
  const label = day ? (day === today() ? "Completed today" : `Completed ${dayLabel(day) === "Yesterday" ? "yesterday" : `on ${dayLabel(day)}`}`) : todayOnly ? "Completed today" : "Recently completed";
  return (
    <details className="rounded-xl border border-line bg-surface">
      <summary className="min-h-11 cursor-pointer px-3 py-2.5 text-sm font-medium">
        {label}
      </summary>
      <div className="border-t border-line p-2">
        {loading ? <p role="status" className="px-2 py-3 text-sm text-muted">Loading completed tasks…</p> : (
          <ItemList items={items} areas={areas} onOpen={onOpen} activeId={activeId} empty="No completed tasks to show." />
        )}
      </div>
    </details>
  );
}
