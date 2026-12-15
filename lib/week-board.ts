// The Plan the days board (Ryan, 2026-12-15): Monday to Sunday, dates only, no time slots.
// Each day shows how many real meetings Google Calendar has on it (read only), so a heavy day stands out.

export type MeetingLike = { title: string; start: string; all_day?: boolean; meeting?: boolean };

const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Real meetings per local day; the same meeting on two calendars counts once. */
export function meetingsByDay(events: MeetingLike[]) {
  const seen = new Set<string>();
  const out = new Map<string, number>();
  for (const e of events) {
    if (!e.meeting || e.all_day) continue;
    const key = `${e.title}|${e.start}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const day = localDay(e.start);
    out.set(day, (out.get(day) ?? 0) + 1);
  }
  return out;
}

export type Cue = { text: string; tone: "open" | "some" | "busy" };

/** "No meetings · open", "2 meetings · open", "4 meetings", "7 meetings · busy". */
export function meetingCue(n: number): Cue {
  if (n === 0) return { text: "No meetings · open", tone: "open" };
  const words = `${n} ${n === 1 ? "meeting" : "meetings"}`;
  if (n <= 2) return { text: `${words} · open`, tone: "open" };
  if (n <= 4) return { text: words, tone: "some" };
  return { text: `${words} · busy`, tone: "busy" };
}
