"use client";

// Weekly Review: the End the day check-ins as a week of dots, one row per core-four area and one for the values.

import { addDays } from "@/lib/dates";
import { AreaIcon } from "@/lib/icons";
import type { Area, DayCheckin, LifeValue } from "@/lib/types";

function ratingDot(r: number | undefined, scale?: 3 | 5): [string, string] | null {
  if (!r) return null;
  if (scale === 5 || r > 3) {
    const cls = r >= 4 ? "bg-[var(--success)]" : r === 3 ? "bg-[var(--sun-strong)]" : "bg-[var(--danger)]";
    return [cls, `${r}/5`];
  }
  const map: Record<number, [string, string]> = {
    1: ["bg-[var(--danger)]", "Rough"],
    2: ["bg-[var(--sun-strong)]", "Okay"],
    3: ["bg-[var(--success)]", "Good"],
  };
  return map[r] ?? null;
}
const LIVED = { no: ["bg-[var(--danger)]", "Not really"], some: ["bg-[var(--sun-strong)]", "Some"], yes: ["bg-[var(--success)]", "Yes"] } as const;

/** `checkins` and `values` come from the scorecard, which waits for all of its data before drawing. */
export function ReviewCheckins({ since, areas, checkins, values }: { since: string; areas: Area[]; checkins: DayCheckin[]; values: LifeValue[] }) {
  const days = Array.from({ length: 7 }, (_, n) => addDays(since, n));
  const byDay = new Map(checkins.map((c) => [c.day, c]));
  const core = areas.filter((a) => a.name !== "General").slice(0, 4);
  const weekday = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "narrow" });
  const dot = (cls: string | undefined, label: string) => (
    <span title={label} aria-label={label} className={`mx-auto block size-3 rounded-full ${cls ?? "border border-[var(--line-strong)]"}`} />
  );
  if (!checkins.some((c) => c.closed_at || Object.keys(c.area_ratings).length || c.value_lived))
    return <p className="text-xs text-[var(--muted)]">End the day check-ins show here as a week of dots once you start closing your days.</p>;
  return (
    <section aria-label="Check-ins" className="rounded-xl border border-[var(--line)] p-3.5">
      <h3 className="text-sm font-semibold text-[var(--navy)]">How the days went</h3>
      <table className="mt-2 w-full text-sm">
        <thead><tr><th className="sr-only">Area</th>{days.map((d) => <th key={d} className="w-8 text-center text-[11px] font-medium text-[var(--muted)]">{weekday(d)}</th>)}</tr></thead>
        <tbody>
          {core.map((a) => (
            <tr key={a.id}>
              <th scope="row" className="py-1.5 text-left font-normal text-[var(--navy)]"><span className="flex items-center gap-2"><AreaIcon icon={a.icon} color={a.color} className="size-4" />{a.name}</span></th>
              {days.map((d) => {
                const chk = byDay.get(d);
                const info = ratingDot(chk?.area_ratings?.[a.id], chk?.rating_scale);
                return <td key={d}>{dot(info?.[0], `${a.name} ${d}: ${info ? info[1] : "no check-in"}`)}</td>;
              })}
            </tr>
          ))}
          <tr>
            <th scope="row" className="py-1.5 text-left font-normal text-[var(--navy)]">Lived my value</th>
            {days.map((d) => {
              const c = byDay.get(d);
              const v = values.find((x) => x.id === c?.value_id)?.name;
              return <td key={d}>{dot(c?.value_lived ? LIVED[c.value_lived][0] : undefined, `${d}${v ? ` (${v})` : ""}: ${c?.value_lived ? LIVED[c.value_lived][1] : "no check-in"}`)}</td>;
            })}
          </tr>
        </tbody>
      </table>
    </section>
  );
}
