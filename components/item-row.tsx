"use client";

import { useId, useState } from "react";
import type { Area, Goal, Item } from "@/lib/types";
import { fmtLen, fmtTime, toHours } from "@/lib/blocks";
import { dayLabel, today, toISO } from "@/lib/dates";
import { completeItem, undoItemCompletion, useCompletedItems, useGoals } from "@/lib/data";
import { AreaBadge, AreaPill, groupByArea } from "./area-badge";

type Select = { selected: Set<string>; toggle: (id: string) => void };
type RowProps = {
  item: Item;
  areas: Area[];
  onOpen: (item: Item) => void;
  select?: Select;
  onSchedule?: (item: Item) => Promise<boolean>;
  scheduleLabel?: string;
  showDate?: boolean;
  /** The task open in the details panel, shown as selected. */
  activeId?: string | null;
  /** A group heading already names the area, so the row leaves it out. */
  hideArea?: boolean;
  /** The goal this task serves, shown on a second line. */
  goal?: Goal;
};

export function ItemRow({ item, areas, onOpen, select, onSchedule, scheduleLabel = "Today", showDate = true, activeId, hideArea, goal }: RowProps) {
  const [busy, setBusy] = useState<"complete" | "schedule" | null>(null);
  const metadataId = useId();
  const area = hideArea ? undefined : areas.find((candidate) => candidate.id === item.area_id);
  const active = activeId === item.id;
  const goalArea = goal && areas.find((candidate) => candidate.id === goal.area_id);
  const overdue = !item.done_at && item.due_date && item.due_date < today();
  const hasMetadata = !!(item.done_at || item.due_time || (showDate && item.due_date) || item.est_min || item.repeat !== "never" || item.must);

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

  return (
    <li aria-current={active ? "true" : undefined}
      className={`flex min-h-11 items-center gap-1 px-1 sm:px-2 md:min-h-10 ${active ? "bg-primary-soft shadow-[inset_3px_0_0_var(--primary)]" : "hover:bg-surface-muted/60"}`}>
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
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 py-1 text-left md:min-h-10">
        <span className={`line-clamp-2 min-w-0 flex-1 break-words text-sm md:line-clamp-1 ${item.done_at ? "text-muted line-through" : "text-text"}`}>
          {item.title}{item.must && <span aria-hidden="true" className="ml-1 text-area-amber">★</span>}
        </span>
        {(hasMetadata || goal) && (
          <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
            {goal && (
              <span id={`${metadataId}-goal`} title={goal.goal} className="hidden max-w-40 items-center gap-1 lg:inline-flex">
                <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: goalArea ? `var(--area-${goalArea.color})` : "var(--muted)" }} />
                <span className="sr-only">Toward goal:</span>
                <span className="truncate">{goal.goal}</span>
              </span>
            )}
            {hasMetadata && (
              <span id={metadataId} className="flex items-center gap-2 whitespace-nowrap">
                {item.must && <span className="sr-only">Must do</span>}
                {item.done_at && <span>Completed · {dayLabel(toISO(new Date(item.done_at)))}</span>}
                {showDate && !item.done_at && item.due_date && <span className={overdue ? "font-medium text-danger" : ""}>{dayLabel(item.due_date)}</span>}
                {!item.done_at && item.due_time && <span className="font-semibold text-primary">{fmtTime(toHours(item.due_time))}</span>}
                {item.est_min ? <span>{fmtLen(item.est_min)}</span> : null}
                {item.repeat !== "never" && <span title="Repeats"><span aria-hidden="true">↻</span><span className="sr-only">Repeats</span></span>}
              </span>
            )}
          </span>
        )}
        {area && <AreaPill area={area} id={`${metadataId}-area`} />}
      </button>
      {onSchedule && (
        <button type="button" disabled={!!busy} onClick={() => void act("schedule", () => onSchedule(item))}
          aria-label={`${scheduleLabel} for ${item.title}`}
          className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-button hover:bg-bg disabled:opacity-50">
          {scheduleLabel}
        </button>
      )}
    </li>
  );
}

export function ItemList({ items, empty, grouped, ...row }: {
  items: Item[];
  empty?: string;
  /** Show area headings (icon, color, name) with an Unassigned group last. */
  grouped?: boolean;
} & Omit<RowProps, "item" | "hideArea" | "goal">) {
  const { goals } = useGoals();
  const goalOf = (item: Item) => (item.goal_id ? goals.find((goal) => goal.id === item.goal_id) : undefined);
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
            {groupItems.map((item) => <ItemRow key={item.id} item={item} goal={goalOf(item)} {...row} hideArea />)}
          </ul>
        </section>
      ))}
    </div>
  );
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
      {items.map((item) => <ItemRow key={item.id} item={item} goal={goalOf(item)} {...row} />)}
    </ul>
  );
}

export function CompletedTasks({ areas, onOpen, todayOnly = false, activeId }: {
  areas: Area[];
  onOpen: (item: Item) => void;
  todayOnly?: boolean;
  activeId?: string | null;
}) {
  const { items, loading } = useCompletedItems(todayOnly);
  return (
    <details className="rounded-xl border border-line bg-surface">
      <summary className="min-h-11 cursor-pointer px-3 py-2.5 text-sm font-medium">
        {todayOnly ? "Completed today" : "Recently completed"}
      </summary>
      <div className="border-t border-line p-2">
        {loading ? <p role="status" className="px-2 py-3 text-sm text-muted">Loading completed tasks…</p> : (
          <ItemList items={items} areas={areas} onOpen={onOpen} activeId={activeId} empty="No completed tasks to show." />
        )}
      </div>
    </details>
  );
}
