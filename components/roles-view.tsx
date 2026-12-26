"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Flame } from "lucide-react";
import { Radar } from "./radar";
import { Segmented } from "./ui/segmented";
import { AreaIcon } from "@/lib/icons";
import { headline, QUIET, type Move } from "@/lib/progress";
import { useProgress, type ProjectStand, type RoleStats } from "@/lib/use-progress";

/** ↑ Toward / ↓ Away / → Steady, with the change in points. */
export function Direction({ move, words = true, className = "" }: { move: Move; words?: boolean; className?: string }) {
  const Icon = move.dir === "toward" ? ArrowUp : move.dir === "away" ? ArrowDown : ArrowRight;
  const tone = move.dir === "toward" ? "bg-success-bg text-success" : move.dir === "away" ? "bg-danger-bg text-danger" : "bg-surface-muted text-muted";
  const word = move.dir === "toward" ? "Toward" : move.dir === "away" ? "Away" : "Steady";
  const points = move.delta > 0 ? `+${move.delta}` : move.delta < 0 ? `−${-move.delta}` : "0";
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-bold ${tone} ${className}`}
      aria-label={`${word}, ${points}`}>
      <Icon className="size-3.5" aria-hidden="true" />{words ? `${word} · ${points}` : points}
    </span>
  );
}

function Line({ label, move, note }: { label: string; move: Move; note?: string }) {
  return (
    <li className="flex items-center justify-between gap-3 border-t border-[var(--surface-muted)] py-3">
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="truncate text-[17px] font-semibold text-navy">{move.name}</p>
        {note && <p className="text-xs text-muted">{note}</p>}
      </div>
      <Direction move={move} words={false} />
    </li>
  );
}

/** The Overwell-style card: core four (or roles) now vs the 4 weeks before. */
export function TowardAway({ areaMoves, roleMoves, roleStats }: { areaMoves: Move[]; roleMoves: Move[]; roleStats: RoleStats[] }) {
  const [view, setView] = useState<"core" | "roles">("core");
  const list = view === "core" ? areaMoves : roleMoves;
  const h = headline(list);
  const quiet = (m: Move) => {
    const s = roleStats.find((r) => r.role.id === m.id);
    return view === "roles" && s && (s.sinceLast === null || s.sinceLast >= QUIET)
      ? s.sinceLast === null ? "Nothing done in 8 weeks" : `Nothing done in ${s.sinceLast} days` : undefined;
  };
  return (
    <section aria-label="Moving toward or away" className="rounded-2xl border border-line bg-white p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-navy">{view === "core" ? "Your core four" : "Your roles"}</h2>
        <Segmented label="Show" value={view} onChange={setView} options={[["core", "Core four"], ["roles", "Roles"]] as const} />
      </div>
      <p className="mt-0.5 text-xs text-muted">Last 4 weeks (solid) vs the 4 before (dashed). Further out is moving toward.</p>
      <div className="grid items-center gap-2 lg:grid-cols-[1fr_20rem]">
      {list.length < 3 ? (
        <p className="py-10 text-center text-sm text-muted">{view === "core" ? "Add your areas to see this." : "Add at least three roles (on each area's page) to see this."}</p>
      ) : (
        <Radar label={`${view === "core" ? "Core four" : "Roles"}: ${list.map((m) => `${m.name} ${m.now} (was ${m.before})`).join(", ")}`}
          axes={list.map((m) => m.name)} now={list.map((m) => m.now)} before={list.map((m) => m.before)} />
      )}
      <ul className="lg:[&>li:first-child]:border-t-0">
        {h.biggest && <Line label="Biggest shift" move={h.biggest} note={quiet(h.biggest)} />}
        {h.slowest && <Line label="Slowest to move" move={h.slowest} note={quiet(h.slowest)} />}
        {h.away.slice(0, 2).map((m) => <Line key={m.id} label="Moving away" move={m} note={quiet(m)} />)}
      </ul>
      </div>
    </section>
  );
}

export function StandLine({ s }: { s: ProjectStand }) {
  const pct = s.parts ? Math.round((s.partsDone / s.parts) * 100) : 0;
  return (
    <Link href={`/projects/${s.project.id}`} className="flex items-center gap-3 border-t border-[var(--surface-muted)] py-2 text-[13px] hover:bg-surface-muted/40">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-navy">{s.project.title}</span>
        <span className="block truncate text-xs text-muted">
          {s.parts ? (s.current ?? "All parts done") : "Not broken down yet"}{s.next ? ` · Next: ${s.next.title}` : ""}
        </span>
      </span>
      {s.parts > 0 && (
        <span className="h-2 w-16 shrink-0 overflow-hidden rounded-full bg-surface-muted" role="progressbar" aria-label={`${s.project.title}: ${s.partsDone} of ${s.parts} parts done`}
          aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(pct, 6)}%` }} />
        </span>
      )}
    </Link>
  );
}

function RoleCard({ s }: { s: RoleStats }) {
  const quiet = s.sinceLast === null || s.sinceLast >= QUIET;
  const best = s.disciplines[0];
  return (
    <li className={`flex flex-col gap-3 rounded-2xl border bg-white p-4 ${s.move.dir === "away" ? "border-[#E5CF86]" : "border-line"}`}>
      <Link href={`/roles/${s.role.id}`} className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-muted">
          <AreaIcon icon={s.role.icon} color={s.area?.color} className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-navy">{s.role.name}</span>
          <span className="block text-xs text-muted">{s.area?.name}</span>
        </span>
        <Direction move={s.move} />
      </Link>
      <dl className="grid grid-cols-3 gap-1.5 text-center">
        {([["done this wk", s.doneThisWeek], ["4-wk avg", s.weeklyAvg], ["overdue", s.overdue]] as const).map(([k, v]) => (
          <div key={k} className="rounded-xl bg-surface-muted px-2 py-1.5">
            <dd className={`text-lg font-bold ${k === "overdue" && v ? "text-danger" : "text-navy"}`}>{v}</dd>
            <dt className="text-[11px] text-muted">{k}</dt>
          </div>
        ))}
      </dl>
      {(quiet || best) && (
        <p className="flex items-center gap-1.5 text-xs text-muted">
          {quiet ? <span className="font-semibold text-danger">{s.sinceLast === null ? "Quiet for 8+ weeks" : `Quiet ${s.sinceLast} days`}</span>
            : <><Flame className="size-3.5 text-[var(--sun-strong)]" aria-hidden="true" /><span>{best.d.name} · {best.kept[0]} of {best.kept[1]} kept</span></>}
        </p>
      )}
      {s.projects.length > 0 && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Projects</p>
          {s.projects.slice(0, 3).map((p) => <StandLine key={p.project.id} s={p} />)}
        </div>
      )}
    </li>
  );
}

/** Projects > Roles: the toward/away chart on top, then a card per role. */
export function RolesView() {
  const p = useProgress();
  if (p.loading) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <div className="space-y-5">
      <TowardAway areaMoves={p.areaMoves} roleMoves={p.roleMoves} roleStats={p.roleStats} />
      {p.roleStats.length ? (
        <ul aria-label="Roles" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {p.roleStats.map((s) => <RoleCard key={s.role.id} s={s} />)}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-line-strong p-6 text-sm text-muted">No roles yet. Add them on each area&apos;s page in Life Plan.</p>
      )}
    </div>
  );
}
