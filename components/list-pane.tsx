"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { DEFAULT_PANE, DEFAULT_WIDTH, STORAGE_KEY, dragTo, fitWidth, nudge, parsePane, type PaneState } from "@/lib/list-pane";

/**
 * Mac list/calendar split for Inbox and Today: drag the divider to resize the list, or tuck it away
 * with the chevron to give the calendar the full width. Remembered on this device (one setting for both pages).
 * With `enabled` false (iPhone / narrow windows) it does nothing and the page keeps its own layout.
 */
export function useListPane(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [pane, setPane] = useState<PaneState>(DEFAULT_PANE);
  const [container, setContainer] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setPane(parsePane(window.localStorage.getItem(STORAGE_KEY)));
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return; // never overwrite the saved setting with the default before it has been read
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pane)); } catch { /* private mode: just not remembered */ }
  }, [pane, loaded]);

  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    const ro = new ResizeObserver(() => setContainer(el.clientWidth));
    ro.observe(el);
    setContainer(el.clientWidth);
    return () => ro.disconnect();
  }, [enabled]);

  const width = fitWidth(pane.width, container);
  const toggle = useCallback(() => setPane((p) => ({ ...p, collapsed: !p.collapsed })), []);

  if (!enabled) return { ref, collapsed: false, gridStyle: undefined, listStyle: undefined, divider: null, gridClass: "" };

  const xFrom = (e: PointerEvent) => e.clientX - (ref.current?.getBoundingClientRect().left ?? 0);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const x = xFrom(e);
    setPane((p) => dragTo(x, ref.current?.clientWidth ?? container, p));
  };
  const endDrag = () => setDragging(false);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      setPane((p) => nudge(p, e.key === "ArrowLeft" ? -1 : 1, container));
    } else if (e.key === "Enter") {
      e.preventDefault();
      toggle();
    }
  };

  const left = pane.collapsed ? 0 : width;
  const gridStyle: CSSProperties = {
    gridTemplateColumns: `${left}px minmax(0, 1fr)`,
    transition: dragging ? "none" : "grid-template-columns 180ms ease",
  };
  // Tucked away: keep it mounted (scroll position, drafts) but out of sight, focus, and the accessibility tree.
  const listStyle: CSSProperties = pane.collapsed ? { visibility: "hidden", minWidth: 0, overflow: "hidden" } : { minWidth: 0 };

  const divider = (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize task list"
      aria-valuemin={0}
      aria-valuemax={container || undefined}
      aria-valuenow={left}
      tabIndex={0}
      data-list-divider
      data-collapsed={pane.collapsed || undefined}
      title="Drag to resize · double-click to reset"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => setPane({ width: DEFAULT_WIDTH, collapsed: false })}
      onKeyDown={onKeyDown}
      style={{ left, transition: dragging ? "none" : "left 180ms ease" }}
      className="group absolute inset-y-0 z-20 w-3 -translate-x-1/2 cursor-col-resize touch-none outline-none motion-reduce:!transition-none"
    >
      <span aria-hidden="true"
        className={`absolute inset-y-0 left-1/2 -translate-x-1/2 transition-[width,background-color] ${dragging ? "w-[3px] bg-[var(--primary)]" : "w-px bg-[var(--line)] group-hover:w-[3px] group-hover:bg-[var(--primary)]/60 group-focus-visible:w-[3px] group-focus-visible:bg-[var(--primary)]"}`} />
      <button
        type="button"
        onClick={toggle}
        aria-label={pane.collapsed ? "Show task list" : "Hide task list"}
        aria-expanded={!pane.collapsed}
        title={pane.collapsed ? "Show task list" : "Hide task list (widen the calendar)"}
        className={`absolute top-[24px] grid size-6 cursor-pointer place-items-center rounded-full border border-[var(--line)] bg-white text-[var(--muted)] shadow-sm hover:border-[var(--primary)] hover:text-[var(--primary)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] ${pane.collapsed ? "left-1.5" : "left-1/2 -translate-x-1/2"}`}
      >
        {pane.collapsed ? <ChevronsRight className="size-3.5" aria-hidden="true" /> : <ChevronsLeft className="size-3.5" aria-hidden="true" />}
      </button>
    </div>
  );

  // Tucked away, the reopen chevron sits at the calendar's left edge: push the calendar's header over to make room.
  const gridClass = `relative${pane.collapsed ? " [&_[data-calendar]>header]:pl-12" : ""}`;
  return { ref, collapsed: pane.collapsed, gridStyle, listStyle, divider, gridClass };
}
