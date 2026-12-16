"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarClock, CalendarDays, MoreHorizontal, Paperclip, Trash2, type LucideIcon } from "lucide-react";
import type { Area, AreaRole, Goal, Item } from "@/lib/types";
import { deleteTask, moveTask, quickMoves, startTouchDrag, taskDragProps, touchDragAvailable } from "@/lib/task-moves";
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
  /** The role within the area this task serves, shown in the area pill. */
  role?: AreaRole;
  /** Today's three: task id to its place (1 to 3), shown as a number before the title. */
  ranks?: Map<string, number>;
  /** Under a project and part heading (Tasks): the row leaves out the goal and part it would repeat. */
  inGroup?: boolean;
  /** Tasks page: "☆ Top 3" pins the task into Today's three (shown on hover on a Mac, always on a phone). */
  onTop3?: (item: Item) => void;
  /** Tasks page: the task's batch or project, shown as a small dotted label where no heading names it. */
  tagOf?: (item: Item) => { label: string; color: string } | null;
};

export function ItemRow({ item, areas, onOpen, select, onSchedule, scheduleLabel = "Today", scheduleIcon: ScheduleIcon, showDate = true, activeId, hideArea, goal: goalIn, role, ranks, inGroup, onTop3, tagOf }: RowProps) {
  const goal = inGroup ? undefined : goalIn;
  const rank = ranks?.get(item.id);
  const [busy, setBusy] = useState<"complete" | "schedule" | null>(null);
  const metadataId = useId();
  const itemArea = areas.find((candidate) => candidate.id === item.area_id);
  const area = hideArea && !role ? undefined : itemArea;
  const active = activeId === item.id;
  const goalArea = goal && areas.find((candidate) => candidate.id === goal.area_id);
  const overdue = !item.done_at && item.due_date && item.due_date < today();
  const chunk = inGroup ? null : item.chunk;
  const tag = tagOf?.(item) ?? null;
  const hasMetadata = !!(tag || chunk || item.done_at || item.due_time || (showDate && item.due_date) || item.est_min || item.repeat !== "never" || item.must || item.attachment_count);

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

  return (
    <li aria-current={active ? "true" : undefined} {...taskDragProps(item, movable && fine)} data-task-row={item.id}
      className={`relative first:rounded-t-xl last:rounded-b-xl data-[touch-dragging]:opacity-40 ${dx ? "overflow-hidden" : ""} ${movable && fine ? "cursor-grab active:cursor-grabbing" : ""} ${movable && touch ? "select-none [-webkit-touch-callout:none]" : ""}`}>
      {dx !== 0 && (
        <div aria-hidden="true" className={`absolute inset-0 flex items-center px-5 text-sm font-semibold text-white ${dx > 0 ? "justify-start bg-primary" : "justify-end bg-danger"}`}>
          {dx > 0
            ? <span className="flex items-center gap-2"><CalendarClock className="size-4" />Schedule</span>
            : <span className="flex items-center gap-2">Delete<Trash2 className="size-4" /></span>}
        </div>
      )}
      <div {...swipeProps} style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        className={`group relative flex min-h-11 touch-pan-y items-center gap-1 px-1 sm:px-2 md:min-h-10 ${dx ? (active ? "" : "bg-surface") : "transition-transform"} ${active ? "bg-primary-soft shadow-[inset_3px_0_0_var(--primary)]" : "hover:bg-surface-muted/60"}`}>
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
          {rank && <span title={`Today's three, #${rank}`} className="mr-1.5 inline-grid size-5 place-items-center rounded-full bg-navy align-[1px] text-[11px] font-bold text-white"><span className="sr-only">Today&apos;s three, number </span>{rank}</span>}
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
                {tag && (
                  <span className="inline-flex min-w-0 max-w-36 items-center gap-1 text-muted">
                    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
                    <span className="truncate">{tag.label}</span>
                  </span>
                )}
                {chunk && (
                  <span title={`Chunk: ${chunk}`} className="min-w-0 max-w-28 truncate rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] font-medium text-navy">
                    <span className="sr-only">Chunk: </span>{chunk}
                  </span>
                )}
                {item.done_at && <span>Completed · {dayLabel(toISO(new Date(item.done_at)))}</span>}
                {showDate && !item.done_at && item.due_date && <span className={overdue ? "font-medium text-danger" : "font-medium text-primary"}>{item.due_window ? windowLabel(item.due_window, item.due_date) : dayLabel(item.due_date)}</span>}
                {!item.done_at && item.due_time && <span className="font-semibold text-primary">{fmtTime(toHours(item.due_time))}</span>}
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
      {onTop3 && movable && !rank && (
        <button type="button" onClick={() => onTop3(item)} aria-label={`Pin ${item.title} to Today's top 3`} title="Pin to Today's top 3"
          className="shrink-0 whitespace-nowrap rounded-full border border-line bg-white px-2 py-0.5 text-[11px] font-semibold text-muted hover:border-primary hover:text-primary focus-visible:opacity-100 md:border-transparent md:bg-transparent md:opacity-0 md:group-hover:opacity-100 md:hover:bg-primary-soft">
          <span aria-hidden="true">☆ </span>Top 3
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

export function ItemList({ items, empty, grouped, flat, ...row }: {
  items: Item[];
  empty?: string;
  /** No box around the rows: a light rule between them (Tasks page groups). */
  flat?: boolean;
  /** Show area headings (icon, color, name) with an Unassigned group last. */
  grouped?: boolean;
} & Omit<RowProps, "item" | "hideArea" | "goal">) {
  const { goals } = useGoals();
  const goalOf = (item: Item) => (item.goal_id ? goals.find((goal) => goal.id === item.goal_id) : undefined);
  const { roles } = useAreaRoles();
  const roleOf = (item: Item) => (item.role_id ? roles.find((role) => role.id === item.role_id) : undefined);
  if (!items.length) return <p className="px-1 py-6 text-sm text-muted">{empty ?? "Nothing here."}</p>;
  if (grouped) return (
    <div className="space-y-4">
      {groupByArea(items, row.areas).map(({ key, area, items: groupItems }) => (
        <section key={key} aria-label={area?.name ?? "Unassigned"} className="space-y-1.5">
          <h3 className="flex items-center justify-between gap-2 px-1">
            {area ? <AreaBadge area={area} size="md" /> : <span className="text-sm font-medium text-muted">Unassigned</span>}
            <span className="text-xs text-muted">{groupItems.length}</span>
          </h3>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {groupItems.map((item) => <ItemRow key={item.id} item={item} goal={goalOf(item)} role={roleOf(item)} {...row} hideArea />)}
          </ul>
        </section>
      ))}
    </div>
  );
  return (
    <ul className={flat ? "divide-y divide-surface-muted" : "divide-y divide-line rounded-xl border border-line bg-surface"}>
      {items.map((item) => <ItemRow key={item.id} item={item} goal={goalOf(item)} role={roleOf(item)} {...row} />)}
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
