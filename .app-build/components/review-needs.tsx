"use client";

// Celebrations 4b in the Weekly Review's scorecard: last week's wins first, then how well each of the
// six human needs was fed over four weeks, and a nudge to plan something for the quietest one.
import { useMemo } from "react";
import { addTasks } from "@/lib/auto-area";
import { NEEDS, needAges, needCounts, needInfo, reviewNudge } from "@/lib/celebrate";
import { useCelebrations, type Win } from "@/lib/celebrations";
import { notify } from "@/lib/task-moves";

const chip = (w: Win) =>
  w.kind === "streak" ? `${w.mark ?? ""} days: ${w.title}`
    : `${w.kind === "milestone" ? "Milestone" : w.kind === "project" ? "Project" : "Goal"}: ${w.title}`;

/** `wins` comes from the scorecard, which waits for all of its data so nothing pops in and pushes the page down. */
export function ReviewNeeds({ since, wins }: { since: string; wins: Win[] }) {
  const { celebrations } = useCelebrations();
  const now = useMemo(() => new Date(), []);
  const from = useMemo(() => {
    const [y, m, d] = since.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  }, [since]);

  const week = wins.filter((w) => Date.parse(w.created_at) >= from);
  const picked = wins.filter((w) => w.celebrated_at && Date.parse(w.celebrated_at) >= from).length;
  const stats = [
    { value: week.filter((w) => w.kind === "three").length, label: "days top 3 all done" },
    { value: week.filter((w) => w.kind === "milestone").length, label: "milestones" },
    { value: week.filter((w) => w.kind === "project" || w.kind === "goal").length, label: "projects & goals done" },
    { value: picked, label: "celebrations picked" },
  ];
  const chips = week.filter((w) => w.kind !== "three");
  const counts = needCounts(wins, now);
  const max = Math.max(1, ...Object.values(counts));
  const nudge = reviewNudge(needAges(wins, now));

  async function plan() {
    if (!nudge) return;
    const label = needInfo(nudge.need).label;
    const top = celebrations.filter((c) => c.need === nudge.need).sort((a, b) => a.sort - b.sort)[0];
    const title = top?.title ?? `Plan one ${label} thing`;
    if (await addTasks({ title })) notify({ message: `Added to Tasks: ${title}` });
  }

  return (
    <section aria-label="Wins and needs" className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-[var(--navy)]">Wins first</h3>
        <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col items-center rounded-xl bg-[var(--surface-muted)] px-2 py-3 text-center">
              <b className="text-2xl tabular-nums text-[var(--navy)]">{s.value}</b>
              <small className="text-xs text-[var(--muted)]">{s.label}</small>
            </div>
          ))}
        </div>
        {chips.length > 0 && (
          <ul aria-label="This week's wins" className="mt-2 flex flex-wrap gap-1.5">
            {chips.map((w) => (
              <li key={w.id} className="rounded-full bg-[var(--idea-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--idea)]">✦ {chip(w)}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-4 md:flex-row">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-[var(--navy)]">Six human needs · last 4 weeks</h3>
          <ul aria-label="Six human needs" className="mt-2 space-y-1.5">
            {NEEDS.map((n) => {
              const c = counts[n.key];
              return (
                <li key={n.key} aria-label={`${n.label}: ${c || "none"}`} className="flex items-center gap-3 text-sm">
                  <span className="w-24 shrink-0 text-[var(--navy)]">{n.label}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <span className="block h-full rounded-full" style={{ width: `${(c / max) * 100}%`, background: n.color }} />
                  </span>
                  <span className={`w-10 shrink-0 text-right text-xs tabular-nums ${c ? "text-[var(--navy)]" : "font-medium text-[var(--danger)]"}`}>{c || "none"}</span>
                </li>
              );
            })}
          </ul>
        </div>
        {nudge && (
          <div data-testid="review-nudge" className="rounded-xl border p-3.5 md:w-[300px]"
            style={{ background: `color-mix(in srgb, ${needInfo(nudge.need).color} 6%, white)`, borderColor: `color-mix(in srgb, ${needInfo(nudge.need).color} 30%, white)` }}>
            <h4 className="text-sm font-semibold text-[var(--navy)]">Nudge</h4>
            <p className="mt-1 text-sm text-[var(--text)]">{nudge.text} Want to plan one this week?</p>
            <button type="button" onClick={() => void plan()}
              className="mt-2.5 min-h-9 rounded-[var(--radius-control)] border border-[var(--line)] bg-white px-3 py-1.5 text-left text-sm leading-snug font-semibold text-[var(--navy)] hover:border-[var(--primary)]">
              Plan one {needInfo(nudge.need).label} item next week
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
