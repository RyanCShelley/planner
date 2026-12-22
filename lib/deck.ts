import type { DayCheckin, DeckCard, LifeValue } from "./types";

// The daily Life Plan stack (Ryan, 2026-12-15: "start small ... learn a little by little"): a short, rotating
// set, about a minute. One mission card, today's value, 3 resolutions (the ones shown longest ago), one
// Financial Focus card and the core four, in a different order each day; the finish card is always last.

export const RESOLUTIONS_PER_DAY = 3;

export type CoreLine = { id: string; name: string; icon: string; line: string };

export type Slide =
  | { kind: "card"; card: DeckCard }
  | { kind: "value"; value: LifeValue }
  | { kind: "core"; areas: CoreLine[] }
  | { kind: "finish" };

/** Days since 1970-01-01 for a YYYY-MM-DD day (the same number all day, everywhere). */
export function dayNumber(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

const pick = <T,>(list: T[], day: string) => (list.length ? list[dayNumber(day) % list.length] : undefined);

/** Today's value: the one he chose, else the next in turn. */
export function valueOfDay(values: LifeValue[], day: string, chosenId?: string | null) {
  return values.find((v) => v.id === chosenId) ?? pick([...values].sort((a, b) => a.sort - b.sort), day);
}

/** Today's resolutions: the ones already shown today, else those shown longest ago (never-shown first). */
export function resolutionsFor(cards: DeckCard[], day: string, n = RESOLUTIONS_PER_DAY) {
  const res = cards.filter((c) => c.kind === "resolution");
  const shownToday = res.filter((c) => c.last_shown === day);
  if (shownToday.length) return shownToday.sort((a, b) => a.sort - b.sort).slice(0, n);
  return [...res].sort((a, b) => (a.last_shown ?? "").localeCompare(b.last_shown ?? "") || a.sort - b.sort).slice(0, n);
}

/** A shuffle that is the same all day and different the next. */
export function dayShuffle<T>(list: T[], day: string): T[] {
  let seed = dayNumber(day) * 2654435761 % 4294967296;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function buildStack({ cards, values, chosenValueId, core, day }: {
  cards: DeckCard[]; values: LifeValue[]; chosenValueId?: string | null; core: CoreLine[]; day: string;
}): Slide[] {
  const sorted = [...cards].sort((a, b) => a.sort - b.sort);
  const mission = pick(sorted.filter((c) => c.kind === "mission"), day);
  const financial = pick(sorted.filter((c) => c.kind === "financial"), day);
  const value = valueOfDay(values, day, chosenValueId);
  const middle: Slide[] = [
    ...(value ? [{ kind: "value", value } as const] : []),
    ...resolutionsFor(cards, day).map((card) => ({ kind: "card", card }) as const),
    ...(financial ? [{ kind: "card", card: financial } as const] : []),
    ...(core.length ? [{ kind: "core", areas: core } as const] : []),
  ];
  return [...(mission ? [{ kind: "card", card: mission } as const] : []), ...dayShuffle(middle, day), { kind: "finish" }];
}

export type LifePlanCardItem =
  | { kind: "mission"; label: string; card: DeckCard }
  | { kind: "value"; label: string; value: LifeValue }
  | { kind: "resolution"; label: string; card: DeckCard };

/**
 * Step 1 of the Morning ritual (D1): Purpose (mission), today's Value, and 3 rotating Resolutions.
 * Financial vision and Core 4 live in their own Morning steps (2 and 3).
 */
export function buildLifePlanCards({ cards, values, chosenValueId, day }: {
  cards: DeckCard[]; values: LifeValue[]; chosenValueId?: string | null; day: string;
}): LifePlanCardItem[] {
  const sorted = [...cards].sort((a, b) => a.sort - b.sort);
  const mission = pick(sorted.filter((c) => c.kind === "mission"), day);
  const value = valueOfDay(values, day, chosenValueId);
  const resolutions = resolutionsFor(cards, day, RESOLUTIONS_PER_DAY);
  return [
    ...(mission ? [{ kind: "mission" as const, label: "Purpose", card: mission }] : []),
    ...(value ? [{ kind: "value" as const, label: "Value", value }] : []),
    ...resolutions.map((card, i) => ({
      kind: "resolution" as const,
      label: `Resolution ${String(i + 1).padStart(2, "0")}`,
      card,
    })),
  ];
}

/** Financial vision cards in configured order for Morning step 2. */
export function financialCardsFor(cards: DeckCard[]): DeckCard[] {
  return cards.filter((c) => c.kind === "financial").sort((a, b) => a.sort - b.sort);
}

/** Days in a row the deck was read, up to today (today not read yet doesn't break it), and the best run. */
export function deckStreak(checkins: Pick<DayCheckin, "day" | "deck_read_at">[], day: string) {
  const read = new Set(checkins.filter((c) => c.deck_read_at).map((c) => dayNumber(c.day)));
  const today = dayNumber(day);
  let current = 0;
  for (let d = read.has(today) ? today : today - 1; read.has(d); d--) current++;
  let best = 0;
  let run = 0;
  for (const d of [...read].sort((a, b) => a - b)) {
    run = read.has(d - 1) ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return { current, best };
}
