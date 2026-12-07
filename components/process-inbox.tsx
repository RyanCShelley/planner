"use client";

import { MoreHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AreaPill } from "@/components/area-badge";
import { HelmMark } from "@/components/brand/helm-logo";
import { NameDialog, SimilarCard } from "@/components/similar-tasks";
import { buttonClass } from "@/components/ui/button";
import { HELM_BUSY, HelmWorkingLabel } from "@/components/ui/helm-working";
import { Segmented } from "@/components/ui/segmented";
import { fmtLen } from "@/lib/blocks";
import { addDays } from "@/lib/dates";
import { showError } from "@/lib/data";
import { findSimilar, saveOrder, type SimilarGroup } from "@/lib/merge";
import { deleteTask, deleteTasks, moveTask, moveTasks, nextWeek, SOMEDAY } from "@/lib/task-moves";
import type { Area, Item } from "@/lib/types";
import { useMediaQuery } from "@/lib/use-media-query";

type Sort = "mine" | "newest" | "oldest" | "area" | "chunk";
const SORTS: readonly (readonly [Sort, string])[] = [["mine", "My order"], ["newest", "Newest"], ["oldest", "Oldest"], ["area", "Area"], ["chunk", "Chunk"]];
const SORT_KEY = "helm:process-inbox:sort";
const NO_CHUNK = "";

/** "My order": the order Ryan dragged, then anything newer in the order it arrived. */
const byMine = (a: Item, b: Item) =>
  (a.inbox_sort ?? Infinity) - (b.inbox_sort ?? Infinity) || a.created_at.localeCompare(b.created_at);

function sortItems(items: Item[], sort: Sort, areas: Area[]): Item[] {
  const list = [...items];
  if (sort === "newest") return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (sort === "oldest") return list.sort((a, b) => a.created_at.localeCompare(b.created_at));
  list.sort(byMine);
  if (sort === "area") {
    const rank = new Map(areas.map((a, i) => [a.id, i]));
    return list.sort((a, b) => (rank.get(a.area_id ?? "") ?? 999) - (rank.get(b.area_id ?? "") ?? 999));
  }
  if (sort === "chunk") {
    // Chunks in the order their first task appears; tasks without one last.
    const first = new Map<string, number>();
    list.forEach((i, n) => i.chunk && !first.has(i.chunk) && first.set(i.chunk, n));
    return list.sort((a, b) => (a.chunk ? first.get(a.chunk)! : Infinity) - (b.chunk ? first.get(b.chunk)! : Infinity));
  }
  return list;
}

/**
 * Weekly Review step 4: process the Inbox. Drag to reorder (handle on Mac, press and hold on iPhone), sort,
 * pick several tasks and act on them together, and ask Helm to find tasks that are the same (merge) or
 * belong together (chunk).
 */
export function ProcessInbox({ items, areas, nextMon }: { items: Item[]; areas: Area[]; nextMon: string }) {
  // iPhone layout (narrow): sort menu, handle on the right, short bar labels, actions through the bar.
  // Dragging itself works by mouse (handle) or touch (hold) whatever the width.
  const narrow = useMediaQuery("(max-width: 767px)");
  const [sort, setSortState] = useState<Sort>("mine");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [groups, setGroups] = useState<SimilarGroup[]>([]);
  const [finding, setFinding] = useState(false);
  const [found, setFound] = useState(false);
  const [dialog, setDialog] = useState<"merge" | "chunk" | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  // While dragging: the list as it will be, the task being carried.
  const [dragOrder, setDragOrder] = useState<Item[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(SORT_KEY) as Sort | null;
    if (saved && SORTS.some(([s]) => s === saved)) setSortState(saved);
  }, []);
  function setSort(next: Sort) {
    setSortState(next);
    window.localStorage.setItem(SORT_KEY, next);
  }

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const sorted = useMemo(() => sortItems(items, sort, areas), [items, sort, areas]);
  const shown = dragOrder ?? sorted;
  const picked = shown.filter((i) => selected.has(i.id));
  const chunks = useMemo(() => [...new Set(items.map((i) => i.chunk).filter((c): c is string => !!c))].sort(), [items]);

  // Helm's groups, only while all their tasks are still here; and each task's flag.
  const liveGroups = groups.filter((g) => g.ids.filter((id) => byId.has(id)).length >= 2);
  const flag = new Map<string, "merge" | "chunk">();
  liveGroups.forEach((g) => g.ids.forEach((id) => flag.set(id, g.kind)));

  // Drop selections of tasks that left the Inbox.
  useEffect(() => {
    setSelected((s) => (([...s].every((id) => byId.has(id))) ? s : new Set([...s].filter((id) => byId.has(id)))));
  }, [byId]);

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function findSimilarTasks() {
    if (finding) return;
    setFinding(true);
    try {
      const result = await findSimilar(sorted);
      setGroups(result);
      setFound(true);
    } catch {
      showError("Helm couldn't look for similar tasks. Try again.");
    } finally {
      setFinding(false);
    }
  }

  // --- Drag to reorder -----------------------------------------------------------------------------------
  const drag = useRef<{ id: string; order: Item[]; y: number; frame: number } | null>(null);

  function begin(id: string) {
    drag.current = { id, order: shown, y: -1, frame: 0 };
    // Near the top or bottom edge, the page scrolls so a task can travel past what's on screen.
    const box = scrollerOf(listRef.current);
    const tick = () => {
      const d = drag.current;
      if (!d) return;
      const edge = 72;
      const top = box === document.scrollingElement ? 0 : Math.max(0, box.getBoundingClientRect().top);
      const bottom = box === document.scrollingElement ? window.innerHeight : Math.min(window.innerHeight, box.getBoundingClientRect().bottom);
      const step = d.y < 0 ? 0 : d.y < top + edge ? -Math.ceil((top + edge - d.y) / 6) : d.y > bottom - edge ? Math.ceil((d.y - bottom + edge) / 6) : 0;
      if (step) {
        box.scrollTop += step;
        moveTo(d.y);
      }
      d.frame = requestAnimationFrame(tick);
    };
    drag.current.frame = requestAnimationFrame(tick);
    setDragOrder(shown);
    setDragId(id);
    setMenu(null);
    document.body.dataset.taskDrag = "true";
    navigator.vibrate?.(10);
  }
  function moveTo(y: number) {
    const d = drag.current;
    const list = listRef.current;
    if (!d || !list) return;
    d.y = y;
    const rows = [...list.querySelectorAll<HTMLElement>("[data-reorder-row]")];
    const others = d.order.filter((i) => i.id !== d.id);
    let index = others.length;
    for (let n = 0, k = 0; n < rows.length; n++) {
      if (rows[n].dataset.reorderRow === d.id) continue;
      const box = rows[n].getBoundingClientRect();
      if (y < box.top + box.height / 2) { index = k; break; }
      k++;
    }
    const next = [...others.slice(0, index), byId.get(d.id)!, ...others.slice(index)];
    if (next.some((i, n) => i.id !== d.order[n].id)) {
      d.order = next;
      setDragOrder(next);
    }
  }
  async function finish(save: boolean) {
    const d = drag.current;
    if (d) cancelAnimationFrame(d.frame);
    drag.current = null;
    delete document.body.dataset.taskDrag;
    setDragId(null);
    if (!d || !save || d.order.every((i, n) => i.id === sorted[n]?.id)) {
      setDragOrder(null);
      return;
    }
    // A drag sets "My order", so the list keeps the new order.
    if (sort !== "mine") setSort("mine");
    // Keep showing the new order until the saved one comes back.
    if (!(await saveOrder(d.order.map((i) => i.id)))) setDragOrder(null);
  }
  useEffect(() => {
    if (!dragOrder || dragId) return;
    if (dragOrder.length === sorted.length && dragOrder.every((i, n) => i.id === sorted[n].id)) setDragOrder(null);
    const t = window.setTimeout(() => setDragOrder(null), 4000);
    return () => window.clearTimeout(t);
  }, [sorted, dragOrder, dragId]);

  // Mouse: drag by the handle.
  function onHandlePointerDown(event: React.PointerEvent, id: string) {
    if (event.pointerType === "touch" || event.button !== 0) return;
    event.preventDefault();
    begin(id);
    const move = (e: PointerEvent) => moveTo(e.clientY);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      void finish(true);
    };
    const cancel = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      void finish(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  }

  // Touch: press and hold a row (or touch the handle) to pick it up; moving first scrolls instead.
  function onRowTouchStart(event: React.TouchEvent, id: string) {
    const t = event.touches[0];
    if (!t || event.touches.length > 1) return;
    const onHandle = (event.target as Element).closest("[data-reorder-handle]");
    const start = { x: t.clientX, y: t.clientY };
    let active = false;
    let timer = 0;
    const move = (e: TouchEvent) => {
      const p = e.touches[0];
      if (!p) return;
      if (!active) {
        if (Math.hypot(p.clientX - start.x, p.clientY - start.y) > 8) stop(false);
        return;
      }
      e.preventDefault(); // hold the page still: the finger is carrying a task
      moveTo(p.clientY);
    };
    const end = () => stop(active);
    const stop = (save: boolean) => {
      window.clearTimeout(timer);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", cancel);
      if (active) void finish(save);
      active = false;
    };
    const cancel = () => stop(false);
    const lift = () => {
      active = true;
      begin(id);
    };
    window.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", cancel);
    if (onHandle) lift();
    else timer = window.setTimeout(lift, 420);
  }

  // --- Acting on tasks -------------------------------------------------------------------------------------
  const clear = () => {
    setSelected(new Set());
    setMore(false);
  };
  async function bulk(kind: "next" | "someday" | "discard") {
    const targets = picked;
    if (!targets.length) return;
    if (kind === "discard") deleteTasks(targets);
    else if (targets.length === 1) await moveTask(targets[0], kind === "next" ? nextWeek(addDays(nextMon, -1)) : SOMEDAY, kind === "next" ? "Planned for next week" : undefined);
    else await moveTasks(targets, kind === "next" ? nextWeek(addDays(nextMon, -1)) : SOMEDAY, kind === "next" ? `Planned ${targets.length} for next week` : undefined);
    clear();
  }

  const showHeaders = sort === "chunk" && !dragId;
  let lastChunk: string | null = null;

  return (
    <div className="space-y-3 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold text-[var(--navy)]">4. Process Inbox</h2>
        <div className="flex flex-wrap items-center gap-2">
          {narrow ? (
            <label className="relative inline-flex h-9 items-center rounded-[var(--radius-control)] bg-surface-muted px-3 text-[13px] text-muted">
              Sort: {SORTS.find(([s]) => s === sort)?.[1]} ▾
              <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="absolute inset-0 appearance-none opacity-0 text-base">
                {SORTS.map(([s, label]) => <option key={s} value={s}>{label}</option>)}
              </select>
            </label>
          ) : (
            <>
              <span className="text-[13px] text-muted">Sort</span>
              <Segmented label="Sort" value={sort} options={SORTS} onChange={setSort} />
            </>
          )}
          <button type="button" onClick={() => void findSimilarTasks()} disabled={finding || items.length < 2}
            className={buttonClass("secondary", "sm", finding ? HELM_BUSY : "")}>
            {finding ? <HelmWorkingLabel label="Looking…" /> : <><HelmMark className="h-4 w-auto" /> Find similar</>}
          </button>
          <Link href="/inbox" className="text-xs font-medium text-[var(--primary)] max-sm:hidden">Open Inbox →</Link>
        </div>
      </div>
      <p className="text-sm text-[var(--muted)]">
        {narrow ? "Hold a task to drag it. " : "Drag to reorder. "}Select tasks to merge, chunk, or plan them together.
      </p>

      {liveGroups.map((g) => (
        <SimilarCard key={g.ids.join()} group={g} items={g.ids.map((id) => byId.get(id)).filter((i): i is Item => !!i)}
          onDone={() => setGroups((all) => all.filter((x) => x !== g))} />
      ))}
      {found && !finding && liveGroups.length === 0 && (
        <p role="status" className="text-sm text-muted">Helm didn&apos;t find any tasks that look alike.</p>
      )}

      {items.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Inbox is clear.</p>
      ) : (
        <ul ref={listRef} aria-label="Inbox to process" className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-white">
          {shown.map((i) => {
            const area = areas.find((a) => a.id === i.area_id);
            const on = selected.has(i.id);
            const header = showHeaders && (i.chunk ?? NO_CHUNK) !== lastChunk;
            lastChunk = i.chunk ?? NO_CHUNK;
            return (
              <li key={i.id} data-reorder-row={i.id} data-task-row={i.id}
                onTouchStart={(e) => onRowTouchStart(e, i.id)}
                className={`relative border-t border-line first:border-t-0 ${on ? "bg-primary-soft" : ""} ${dragId === i.id ? "z-10 bg-white shadow-lg ring-1 ring-primary" : ""}`}>
                {header && (
                  <p className="border-b border-line bg-surface-muted px-4 py-1.5 text-xs font-semibold text-primary-hover">
                    {i.chunk ?? <span className="text-muted">Not in a chunk</span>}
                  </p>
                )}
                <div className="flex items-start gap-2.5 px-3 py-2.5 select-none md:items-center">
                  {!narrow && (
                    <span data-reorder-handle onPointerDown={(e) => onHandlePointerDown(e, i.id)} aria-hidden="true"
                      className="mt-0.5 cursor-grab touch-none px-0.5 text-[13px] tracking-[-2px] text-[#A9B6C2] active:cursor-grabbing md:mt-0">⋮⋮</span>
                  )}
                  <input type="checkbox" checked={on} onChange={() => toggle(i.id)} aria-label={`Select ${i.title}`}
                    className="mt-0.5 size-[18px] shrink-0 accent-[var(--primary)] md:mt-0" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1 md:flex-row md:items-center md:gap-2">
                    <span className="min-w-0 flex-1 break-words text-[14px] text-navy">{i.title}</span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      {flag.get(i.id) === "merge" && <span className="rounded-md bg-idea-bg px-2 py-0.5 text-xs font-medium text-idea">Possible duplicate</span>}
                      {flag.get(i.id) === "chunk" && <span className="rounded-md bg-surface-muted px-2 py-0.5 text-xs font-medium text-muted">Related</span>}
                      {i.chunk && sort !== "chunk" && <span className="rounded-md bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary-hover">⧉ {i.chunk}</span>}
                      {area && !narrow && <AreaPill area={area} />}
                      {i.est_min ? <span className="text-xs text-muted">{fmtLen(i.est_min)}</span> : null}
                    </span>
                  </div>
                  {narrow ? (
                    <span data-reorder-handle aria-hidden="true" className="touch-none px-1 text-[15px] tracking-[-2px] text-[#A9B6C2]">⋮⋮</span>
                  ) : (
                    <div className="relative">
                      <button type="button" aria-label={`Actions for ${i.title}`} aria-haspopup="menu" aria-expanded={menu === i.id}
                        onClick={() => setMenu(menu === i.id ? null : i.id)}
                        className="grid size-8 place-items-center rounded-md text-muted hover:bg-surface-muted hover:text-navy">
                        <MoreHorizontal className="size-4" />
                      </button>
                      {menu === i.id && (
                        <div role="menu" className="absolute right-0 top-9 z-20 w-40 rounded-[var(--radius-control)] border border-line bg-white py-1 shadow-lg">
                          <button role="menuitem" type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-muted"
                            onClick={() => { setMenu(null); void moveTask(i, nextWeek(addDays(nextMon, -1)), "Planned for next week"); }}>Next Week</button>
                          <button role="menuitem" type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-muted"
                            onClick={() => { setMenu(null); void moveTask(i, SOMEDAY); }}>Someday</button>
                          <button role="menuitem" type="button" className="block w-full px-3 py-2 text-left text-sm text-danger hover:bg-surface-muted"
                            onClick={() => { setMenu(null); deleteTask(i); }}>Discard</button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {picked.length > 0 && (
        <div role="toolbar" aria-label="Selected tasks"
          className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-30 mx-auto flex max-w-2xl flex-wrap items-center justify-center gap-1.5 rounded-2xl bg-navy p-2 text-white shadow-2xl md:bottom-6 md:inset-x-6">
          <span className="px-2 text-sm font-semibold">{narrow ? picked.length : `${picked.length} selected`}</span>
          <BarButton disabled={picked.length < 2} onClick={() => setDialog("merge")}>Merge</BarButton>
          <BarButton onClick={() => setDialog("chunk")}>{narrow ? "Chunk" : "Chunk together…"}</BarButton>
          <BarButton primary onClick={() => void bulk("next")}>{narrow ? "Next wk" : "Next Week"}</BarButton>
          {narrow && !more ? (
            <BarButton label="More actions" onClick={() => setMore(true)}>⋯</BarButton>
          ) : (
            <>
              <BarButton onClick={() => void bulk("someday")}>Someday</BarButton>
              <BarButton onClick={() => void bulk("discard")}>Discard</BarButton>
            </>
          )}
          <button type="button" aria-label="Clear selection" onClick={clear} className="grid size-9 place-items-center rounded-lg text-white/70 hover:text-white">
            <X className="size-4" />
          </button>
        </div>
      )}

      <NameDialog mode={dialog} items={picked} chunks={chunks} onClose={(done) => { setDialog(null); if (done) clear(); }} />
    </div>
  );
}

/** The nearest ancestor that scrolls vertically, else the page. */
function scrollerOf(el: Element | null): Element {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === "auto" || overflowY === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement ?? document.documentElement;
}

function BarButton({ children, onClick, primary, disabled, label }: { children: React.ReactNode; onClick: () => void; primary?: boolean; disabled?: boolean; label?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
      className={`h-9 rounded-lg px-3 text-[13px] font-semibold disabled:opacity-40 ${primary ? "bg-primary text-white" : "border border-white/15 bg-white/10 text-white hover:bg-white/20"}`}>
      {children}
    </button>
  );
}
