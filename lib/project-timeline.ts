import { addDays } from "./dates.ts";
import { isWeekday } from "./today.ts";
import type { ChunkOrder, Item, Project } from "./types";

export type ProjectBatch = {
  name: string;
  why?: string;
  isMaybe: boolean;
  items: Item[];
  startDate: string | null;
  endDate: string | null;
};

export type TimelineColumn = {
  key: string;
  label: string;
  start: string;
  end: string;
};

export type TimelineBar = {
  batch: ProjectBatch;
  startCol: number;
  spanCols: number;
  rangeLabel: string;
};

const shortDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

/** Format a compact date range like "Jan 4–8, 2027" or "Jan 4–5". */
export function formatSpan(start: string, end: string, includeYear = false): string {
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  const sDate = new Date(sy, sm - 1, sd);
  const eDate = new Date(ey, em - 1, ed);
  const sMon = sDate.toLocaleDateString("en-US", { month: "short" });
  const eMon = eDate.toLocaleDateString("en-US", { month: "short" });
  const yr = includeYear ? `, ${ey}` : "";
  if (start === end) return `${sMon} ${sd}${yr}`;
  if (sy === ey && sm === em) return `${sMon} ${sd}–${ed}${yr}`;
  return `${sMon} ${sd} – ${eMon} ${ed}${yr}`;
}

/** Group project items into ordered batches from `chunk_order` plus any extra chunk names. */
export function buildProjectBatches(
  project: Pick<Project, "chunk_order">,
  items: Item[],
  proposedDates: Record<string, string> = {},
): { batches: ProjectBatch[]; ungrouped: Item[] } {
  const order: ChunkOrder[] = (project.chunk_order ?? []).filter((c) => Boolean(c?.name?.trim()));
  const knownNames = new Set(order.map((c) => c.name));
  const extraNames = [...new Set(items.map((i) => i.chunk).filter((c): c is string => Boolean(c && !knownNames.has(c))))];
  const allDefs: ChunkOrder[] = [...order, ...extraNames.map((name) => ({ name }))];

  const byChunk = new Map<string, Item[]>();
  const ungrouped: Item[] = [];
  for (const item of items) {
    if (item.chunk) {
      const list = byChunk.get(item.chunk) ?? [];
      list.push(item);
      byChunk.set(item.chunk, list);
    } else {
      ungrouped.push(item);
    }
  }

  const batches: ProjectBatch[] = allDefs
    .map((def) => {
      const list = (byChunk.get(def.name) ?? []).sort(
        (a, b) => (a.seq ?? 999) - (b.seq ?? 999) || a.created_at.localeCompare(b.created_at),
      );
      const isMaybe = list.length > 0 && list.every((i) => Boolean(i.maybe));
      const dates = list
        .filter((i) => !i.maybe)
        .map((i) => i.due_date ?? proposedDates[i.id] ?? null)
        .filter((d): d is string => Boolean(d))
        .sort();
      return {
        name: def.name,
        why: def.why,
        isMaybe,
        items: list,
        startDate: dates[0] ?? null,
        endDate: dates.at(-1) ?? null,
      };
    })
    .filter((b) => b.items.length > 0 || knownNames.has(b.name));

  return { batches, ungrouped };
}

/** Next N weekdays starting on or after `startDay`. */
function nextWeekdays(startDay: string, count: number): string[] {
  const out: string[] = [];
  let cur = startDay;
  for (let i = 0; i < 180 && out.length < count; i++) {
    if (isWeekday(cur)) out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

/**
 * Propose realistic weekday dates for unscheduled Musts in batch order,
 * staying within `[tomorrow, finishDate]` when a finish date is set.
 */
export function suggestTimelineDates(
  items: Item[],
  project: Pick<Project, "chunk_order" | "finish_date">,
  todayIso: string,
): Record<string, string> {
  const { batches, ungrouped } = buildProjectBatches(project, items);
  const ordered = [
    ...batches.filter((b) => !b.isMaybe).flatMap((b) => b.items),
    ...ungrouped,
  ].filter((i) => !i.done_at && !i.maybe && !i.due_date);

  if (ordered.length === 0) return {};

  const start = addDays(todayIso, 1);
  let pool = nextWeekdays(start, Math.max(ordered.length, 5));
  if (project.finish_date && project.finish_date > todayIso) {
    const within: string[] = [];
    let cur = start;
    while (cur <= project.finish_date && within.length < 180) {
      if (isWeekday(cur)) within.push(cur);
      cur = addDays(cur, 1);
    }
    if (within.length > 0) pool = within;
  }

  const out: Record<string, string> = {};
  ordered.forEach((item, idx) => {
    const slot =
      ordered.length <= pool.length
        ? Math.min(pool.length - 1, Math.floor((idx * Math.min(pool.length, Math.max(ordered.length, 5))) / ordered.length))
        : Math.min(pool.length - 1, Math.floor((idx * pool.length) / ordered.length));
    out[item.id] = pool[slot];
  });
  return out;
}

/** Build either a 5-day workweek grid (when span <= 7 days) or weekly columns (up to 6 weeks). */
export function buildTimelineGrid(
  batches: ProjectBatch[],
  todayIso: string,
): { columns: TimelineColumn[]; bars: TimelineBar[]; headerSpan: string } {
  const mustBatches = batches.filter((b) => !b.isMaybe && b.items.some((i) => !i.maybe));
  const allDates = mustBatches
    .flatMap((b) => [b.startDate, b.endDate])
    .filter((d): d is string => Boolean(d))
    .sort();

  const first = allDates[0] ?? nextWeekdays(addDays(todayIso, 1), 1)[0];
  const last = allDates.at(-1) ?? addDays(first, 4);

  const [fy, fm, fd] = first.split("-").map(Number);
  const [ly, lm, ld] = last.split("-").map(Number);
  const spanDays = Math.max(1, Math.round((Date.UTC(ly, lm - 1, ld) - Date.UTC(fy, fm - 1, fd)) / 86_400_000) + 1);

  let columns: TimelineColumn[] = [];
  if (spanDays <= 7) {
    // 5-column workweek starting from the Monday of `first` (or 5 consecutive weekdays from `first`).
    const dow = new Date(Date.UTC(fy, fm - 1, fd)).getUTCDay();
    const mon = dow === 0 ? addDays(first, 1) : dow === 6 ? addDays(first, 2) : addDays(first, 1 - dow);
    const days = Array.from({ length: 5 }, (_, i) => addDays(mon, i));
    // If `last` falls past Friday, start on `first` instead and take 5 weekdays.
    const base = last > days[4] ? nextWeekdays(first, 5) : days;
    columns = base.map((iso) => {
      const [y, m, d] = iso.split("-").map(Number);
      const wd = new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short" }).toUpperCase();
      return { key: iso, label: `${wd} ${d}`, start: iso, end: iso };
    });
  } else {
    const weeks = Math.min(6, Math.max(2, Math.ceil(spanDays / 7)));
    const stepDays = Math.max(7, Math.ceil(spanDays / weeks));
    columns = Array.from({ length: weeks }, (_, idx) => {
      const s = addDays(first, idx * stepDays);
      const e = idx === weeks - 1 && last > addDays(s, stepDays - 1) ? last : addDays(s, stepDays - 1);
      return { key: s, label: shortDay(s).toUpperCase(), start: s, end: e };
    });
  }

  const bars: TimelineBar[] = mustBatches.map((batch, idx) => {
    if (!batch.startDate || !batch.endDate) {
      const col = Math.min(idx, columns.length - 1);
      return { batch, startCol: col, spanCols: 1, rangeLabel: "Unscheduled" };
    }
    let startCol = columns.findIndex((c) => batch.startDate! <= c.end);
    if (startCol < 0) startCol = columns.length - 1;
    let endCol = columns.findIndex((c) => batch.endDate! <= c.end);
    if (endCol < 0) endCol = columns.length - 1;
    if (endCol < startCol) endCol = startCol;
    return {
      batch,
      startCol,
      spanCols: Math.max(1, endCol - startCol + 1),
      rangeLabel: formatSpan(batch.startDate, batch.endDate),
    };
  });

  const headerSpan = columns.length ? formatSpan(columns[0].start, columns[columns.length - 1].end, true) : "";
  return { columns, bars, headerSpan };
}
