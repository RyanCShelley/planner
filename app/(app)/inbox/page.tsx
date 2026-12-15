"use client";

import { useState } from "react";
import { CompletedTasks, ItemList } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { GroupToggle, useGroupMode } from "@/components/area-badge";
import { DayCalendar, useMediaQuery } from "@/components/day-calendar";
import { useListPane } from "@/components/list-pane";
import { useAreas, useItems } from "@/lib/data";
import { INBOX, isInbox, moveTask, useTaskDrop } from "@/lib/task-moves";
import type { Item } from "@/lib/types";

export default function InboxPage() {
  const { areas } = useAreas();
  const { items: openItems, loading } = useItems();
  const [showAll, setShowAll] = useState(false);
  const [areaFilter, setAreaFilter] = useState("");
  const [editing, setEditing] = useState<Item | null>(null);
  const [groupMode, setGroupMode] = useGroupMode("inbox");
  // On a Mac-sized screen the Inbox sits beside the calendar, as in Akiflow.
  const wide = useMediaQuery("(min-width: 1024px)");
  const pane = useListPane(wide);
  // A task dragged here from the calendar (or elsewhere) goes back to the Inbox.
  const inboxDrop = useTaskDrop((item) => void moveTask(item, INBOX, "Moved to Inbox"), { ignoreOwn: true });

  const inbox = openItems.filter(isInbox);
  const items = showAll ? openItems.filter((item) => !areaFilter || item.area_id === areaFilter) : inbox;

  return (
    <div ref={pane.ref} style={pane.gridStyle} className={`lg:-m-8 lg:grid lg:h-[calc(100dvh-64px)] lg:grid-cols-[520px_minmax(0,1fr)] lg:overflow-hidden ${pane.gridClass}`}>
    <div style={pane.listStyle} className="mx-auto max-w-3xl space-y-4 lg:w-full lg:max-w-none lg:overflow-y-auto lg:px-6 lg:py-6 md:pt-2 lg:pt-6">
      <header className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-8 text-navy">{showAll ? "All Tasks" : "Inbox"}</h1>
          <p className="text-[13px] text-muted">
            {showAll ? "Every open task" : items.length ? `${items.length} to process` : "Nothing to process"}
            <span aria-hidden="true"> · </span>
            <button type="button" className="font-medium text-button hover:underline" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show Inbox" : "All Tasks"}
            </button>
          </p>
        </div>
        <GroupToggle mode={groupMode} onChange={setGroupMode} />
      </header>

      {showAll && (
        <select aria-label="Filter by area" value={areaFilter} onChange={(event) => setAreaFilter(event.target.value)}
          className="min-h-11 max-w-full rounded-[var(--radius-control)] border border-line bg-white px-3 text-base">
          <option value="">All areas</option>
          {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
        </select>
      )}

      <div {...(showAll ? {} : inboxDrop.props)} aria-label="Inbox tasks"
        className="rounded-xl data-[drop-over]:outline-2 data-[drop-over]:outline-offset-4 data-[drop-over]:outline-dashed data-[drop-over]:outline-primary">
      {loading ? <p role="status" className="text-sm text-muted">Loading tasks…</p> : (
        <ItemList items={items} areas={areas} onOpen={setEditing} activeId={editing?.id} grouped={groupMode === "area"}
          empty={showAll ? "No open tasks." : "Inbox is empty."} />
      )}
      </div>
      <CompletedTasks areas={areas} onOpen={setEditing} activeId={editing?.id} />
    </div>
    {pane.divider}
    {wide && <DayCalendar className="flex h-full min-h-0" onOpenItem={setEditing} />}
    {/* Outside the list so a task opened from the calendar still shows while the list is tucked away. */}
    <ItemSheet item={editing} areas={areas} onClose={() => setEditing(null)} />
    </div>
  );
}
