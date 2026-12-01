// Which Google events Helm draws: an event a Helm slot took over is never drawn (the slot stands in for it),
// and an event the person hid (one occurrence, a repeating series, or a whole calendar) is drawn only
// when "Show hidden" is on. Nothing here touches Google, so Google still shows the person busy.

export type VisEvent = { id: string; calendar_id?: string; series_id?: string | null };
export type VisHide = { scope: "event" | "series" | "calendar"; key: string };

/** The hide rule that matches an event, most specific first, or null. */
export function hideFor<H extends VisHide>(ev: VisEvent, hides: H[]): H | null {
  return (
    hides.find((h) => h.scope === "event" && h.key === ev.id) ??
    (ev.series_id ? hides.find((h) => h.scope === "series" && h.key === ev.series_id) : undefined) ??
    (ev.calendar_id ? hides.find((h) => h.scope === "calendar" && h.key === ev.calendar_id) : undefined) ??
    null
  );
}

/**
 * Splits events into what to draw. `hidden` marks events drawn only because "Show hidden" is on.
 * Taken-over events are dropped either way.
 */
export function visibleEvents<E extends VisEvent>(
  events: E[],
  hides: VisHide[],
  takenOver: Set<string>,
  showHidden: boolean,
): { events: (E & { hidden?: boolean })[]; hiddenCount: number } {
  const out: (E & { hidden?: boolean })[] = [];
  let hiddenCount = 0;
  for (const ev of events) {
    if (takenOver.has(ev.id)) continue;
    if (hideFor(ev, hides)) {
      hiddenCount++;
      if (showHidden) out.push({ ...ev, hidden: true });
      continue;
    }
    out.push(ev);
  }
  return { events: out, hiddenCount };
}
