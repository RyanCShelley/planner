"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Flame } from "lucide-react";
import { Direction } from "@/components/roles-view";
import { ItemList } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { cadenceLabel } from "@/lib/disciplines";
import { useAreas } from "@/lib/data";
import { AreaIcon } from "@/lib/icons";
import { useProgress } from "@/lib/use-progress";
import type { Item } from "@/lib/types";

const card = "rounded-2xl border border-line bg-white p-4";
const lbl = "text-[11px] font-bold uppercase tracking-wider text-muted";

/** One role: where its projects stand, its open tasks, its last 4 weeks and disciplines, and its direction. */
export default function RolePage() {
  const { id } = useParams<{ id: string }>();
  const p = useProgress();
  const { areas } = useAreas();
  const [open, setOpen] = useState<Item | null>(null);
  const s = p.roleStats.find((r) => r.role.id === id);
  if (p.loading) return <p className="text-sm text-muted">Loading…</p>;
  if (!s) return <p className="text-sm text-muted">That role isn&apos;t here any more. <Link href="/projects?tab=roles" className="text-primary hover:underline">Back to Roles</Link></p>;
  const max = Math.max(1, ...s.weeks);
  const doneNow = s.weeks.reduce((a, b) => a + b, 0);
  const openTasks = [...s.open].sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));

  return (
    <div className="max-w-6xl space-y-5">
      <nav className="text-xs text-muted"><Link href="/projects?tab=roles" className="hover:underline">Projects › Roles</Link></nav>
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-12 place-items-center rounded-xl bg-surface-muted"><AreaIcon icon={s.role.icon} color={s.area?.color} className="size-6" /></span>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-8 text-navy">{s.role.name}</h1>
          <p className="text-[13px] text-muted">{s.area?.name}</p>
        </div>
        <Direction move={s.move} className="text-sm" />
      </header>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <section aria-label="Projects, where they stand" className={card}>
            <p className={lbl}>Projects, where they stand</p>
            {s.projects.length ? s.projects.map((st) => (
              <div key={st.project.id} className="border-t border-[var(--surface-muted)] py-3 first-of-type:border-0">
                <Link href={`/projects/${st.project.id}`} className="font-semibold text-navy hover:underline">{st.project.title}</Link>
                {st.parts > 0 ? (
                  <p className="mt-1 text-[13px] text-muted">{st.partsDone} of {st.parts} parts done{st.current ? ` · now on ${st.current.replace(/^Part \d+ of \d+ · /, "")}` : ""}</p>
                ) : (
                  <p className="mt-1 text-[13px] text-muted">Not grouped into parts yet · <Link href={`/projects/${st.project.id}`} className="font-semibold text-primary hover:underline">Plan it</Link></p>
                )}
                {st.next && <p className="text-[13px] text-muted">Next action: <span className="text-navy">{st.next.title}</span></p>}
              </div>
            )) : <p className="mt-2 text-sm text-muted">No projects serve this role yet. A project counts here when its goal names this role.</p>}
          </section>
          <section aria-label={`Open tasks for ${s.role.name}`} className="space-y-2">
            <p className={lbl}>Open tasks · {openTasks.length}</p>
            <ItemList items={openTasks} areas={areas} onOpen={setOpen} activeId={open?.id} empty="Nothing open for this role." />
          </section>
        </div>
        <div className="space-y-4">
          <section aria-label="Last 4 weeks" className={card}>
            <p className={lbl}>Last 4 weeks</p>
            <div className="mt-3 flex items-end gap-4">
              <div className="flex h-16 items-end gap-1.5" aria-hidden="true">
                {s.weeks.map((w, i) => <span key={i} className={`w-5 rounded ${i === 3 ? "bg-primary" : "bg-[#BCD6F3]"}`} style={{ height: `${Math.max(6, (w / max) * 100)}%` }} />)}
              </div>
              <p className="text-[13px] text-muted">{doneNow} done · {s.doneThisWeek} this week<br />
                {s.sinceLast === null ? "Nothing done in 8 weeks" : s.sinceLast === 0 ? "Last done: today" : s.sinceLast === 1 ? "Last done: yesterday" : `Last done: ${s.sinceLast} days ago`}</p>
            </div>
          </section>
          <section aria-label="Disciplines" className={card}>
            <p className={lbl}>Disciplines</p>
            {s.disciplines.length ? s.disciplines.map(({ d, kept }) => (
              <p key={d.id} className="mt-2 flex items-center gap-1.5 text-[13px]">
                <Flame className="size-4 text-[var(--sun-strong)]" aria-hidden="true" /><b className="text-navy">{d.name}</b>
                <span className="text-muted">{cadenceLabel(d).toLowerCase()} · {kept[0]} of {kept[1]} kept in 4 weeks</span>
              </p>
            )) : <p className="mt-2 text-sm text-muted">None tied to this role.</p>}
          </section>
          <section aria-label="Toward or away" className={card}>
            <div className="flex items-center justify-between"><p className={lbl}>Toward or away</p><Direction move={s.move} words={false} /></div>
            <p className="mt-2 text-[13px] text-muted">Last 4 weeks vs the 4 before, from tasks done{s.disciplines.length ? " and discipline days kept" : ""}. Score {s.move.now}, was {s.move.before}.</p>
          </section>
        </div>
      </div>
      <ItemSheet item={open} areas={areas} onClose={() => setOpen(null)} />
    </div>
  );
}
