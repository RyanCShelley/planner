"use client";

import { useId } from "react";
import { EyeOff, X } from "lucide-react";
import { useMobileDialog } from "@/components/use-mobile-dialog";
import { hideEvent, setCalendarShown } from "@/lib/calendar-choices";
import type { CalendarEvent } from "@/lib/integrations";
import { notify } from "@/lib/task-moves";

/** Tap an event to stop seeing it in helm. Google keeps it. */
export function EventSheet({ event, onClose }: { event: CalendarEvent | null; onClose: () => void }) {
  const id = useId();
  const { ref } = useMobileDialog(!!event, { onClose });
  if (!event) return null;
  const pick = (act: () => Promise<unknown>) => () => { onClose(); void act(); };
  const calendar = event.calendar_id && !event.calendar_primary ? { id: event.calendar_id, name: event.calendar_name ?? "this calendar" } : null;
  const row = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium text-navy hover:bg-surface-muted";
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-x-0 bottom-[var(--sheet-bottom,0px)] top-auto m-0 max-h-[var(--sheet-height,90dvh)] w-full max-w-none overflow-y-auto rounded-t-3xl bg-white p-0 text-text shadow-2xl backdrop:bg-navy/40 md:inset-0 md:m-auto md:h-fit md:w-[24rem] md:rounded-3xl">
      <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="mb-2 flex items-start justify-between gap-3 pl-3">
          <div className="min-w-0 pt-1.5">
            <h2 id={id} className="text-lg font-bold leading-snug text-navy">{event.title}</h2>
            <p className="text-[13px] text-muted">{event.calendar_name}</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-muted"><X className="size-5" aria-hidden="true" /></button>
        </div>
        <button type="button" className={row} onClick={pick(() => hideEvent(event, false))}><EyeOff className="size-[18px] text-primary" aria-hidden="true" />{event.series_id ? "Hide just this one" : "Hide this event"}</button>
        {event.series_id && <button type="button" className={row} onClick={pick(() => hideEvent(event, true))}><EyeOff className="size-[18px] text-primary" aria-hidden="true" />Hide it every time</button>}
        {calendar && (
          <button type="button" className={row} onClick={pick(async () => { if (await setCalendarShown(calendar, false)) notify({ message: `Hidden: ${calendar.name}`, undo: () => void setCalendarShown(calendar, true) }); })}>
            <EyeOff className="size-[18px] text-primary" aria-hidden="true" /><span className="min-w-0 truncate">Hide the {calendar.name} calendar</span></button>
        )}
        <p className="px-3 pt-2 text-xs text-muted">Google Calendar doesn&apos;t change. Bring things back in Settings.</p>
      </div>
    </dialog>
  );
}
