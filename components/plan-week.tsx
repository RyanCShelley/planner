"use client";

// Plan the week, the second half of the Weekly Review: Capture > Batch > Teamwork commitments > Plan the days.
// Batch only groups (paper-style headings in items.chunk, Work or Personal in items.work); days come after
// (components/week-board.tsx). No time slots (Ryan, 2026-12-15). Teamwork is read only here.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Mic, Plus, Sparkles } from "lucide-react";
import { fmtHours } from "@/lib/fmt";
import { HELM_BUSY, HelmWheel } from "@/components/ui/helm-working";
import { addTasks } from "@/lib/auto-area";
import { db, mutate, openCapture, useTeamworkConnection } from "@/lib/data";
import { aiBatch, teamworkWeek, type TeamworkTask } from "@/lib/integrations";
import { isInbox, notify } from "@/lib/task-moves";
import type { Item } from "@/lib/types";

const twEst = (t: TeamworkTask) => t.est_min ?? 60;
const card = "rounded-2xl border border-[var(--line)] bg-white p-4";
const h3 = "text-sm font-semibold text-[var(--navy)]";
const sub = "text-xs text-[var(--muted)]";
const TW = "#6F4BB8";

/** Teamwork tasks for the week, loaded once for steps 8 to 10. */
export function useTeamworkWeek(weekStart: string) {
  const connected = useTeamworkConnection();
  const [state, setState] = useState<{ tasks: TeamworkTask[] | null; error: string | null }>({ tasks: null, error: null });
  useEffect(() => {
    if (!connected.settings) return;
    teamworkWeek(weekStart).then((r) => setState({ tasks: r.tasks, error: null }), (e: Error) => setState({ tasks: [], error: e.message }));
  }, [weekStart, connected.settings]);
  return { connected: !!connected.settings, loading: connected.loading || (!!connected.settings && state.tasks === null), ...state };
}

function WorkTag({ item }: { item: Item }) {
  const work = !!item.work;
  return (
    <button type="button" aria-pressed={work} aria-label={`${item.title}: ${work ? "Work" : "Personal"}`}
      onClick={(e) => { e.stopPropagation(); void mutate(db().from("items").update({ work: !work }).eq("id", item.id)); }}
      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${work ? "bg-[#E8F0FB] text-[#1B5FA8]" : "bg-[#EEF7EA] text-[#3B7A2A]"}`}>
      {work ? "Work" : "Personal"}
    </button>
  );
}

// --- 6. Capture -------------------------------------------------------------------------------------------
export function CaptureStep({ inbox }: { inbox: Item[] }) {
  const [text, setText] = useState("");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  async function add() {
    if (lines.length && (await addTasks(lines.map((title) => ({ title: title.slice(0, 250) }))))) setText("");
  }
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-[var(--navy)]">Capture</h2>
        <p className={sub}>Get it all out: one thing per line. No sorting, no dates. Batch is next.</p>
      </div>
      <div className={card}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} aria-label="Brain dump, one per line"
          placeholder={"Call Mom about Christmas\nRenew car registration\nReply to Mark re: Caliber SOW"}
          className="w-full resize-y rounded-lg border border-[var(--line)] p-3 text-base outline-none focus:border-[var(--primary)] md:text-sm" />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => openCapture("voice")}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 text-sm font-semibold text-white">
            <Mic className="size-4" aria-hidden="true" />Speak it
          </button>
          <button type="button" disabled={!lines.length} onClick={() => void add()}
            className="h-10 rounded-lg border border-[var(--line)] px-4 text-sm font-semibold text-[var(--navy)] disabled:opacity-40">
            Add {lines.length || ""}
          </button>
        </div>
      </div>
      <div className={card}>
        <h3 className={h3}>Not scheduled yet <span className="font-medium text-[var(--muted)]">{inbox.length}</span></h3>
        {inbox.length === 0 ? <p className={`mt-1 ${sub}`}>Nothing waiting without a day.</p> : (
          // Columns of up to 8 that sit side by side on a Mac, so the list never runs down the page.
          <ul aria-label="Not scheduled yet" className="mt-2 grid gap-1.5 md:grid-flow-col md:auto-cols-fr md:[grid-template-rows:repeat(var(--rows),auto)]"
            style={{ ["--rows" as string]: Math.ceil(inbox.length / Math.ceil(inbox.length / 8)) }}>
            {inbox.map((i) => <li key={i.id} className="truncate rounded-lg border border-[var(--line)] px-3 py-2 text-sm">{i.title}</li>)}
          </ul>
        )}
        {inbox.length > 0 && <p className={`mt-2 ${sub}`}>You&apos;ll group these next.</p>}
      </div>
    </div>
  );
}

// --- 7. Batch ---------------------------------------------------------------------------------------------
export function BatchStep({ items }: { items: Item[] }) {
  const inbox = useMemo(() => items.filter(isInbox), [items]);
  const [extra, setExtra] = useState<string[]>([]);
  const [newHeading, setNewHeading] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const headings = useMemo(() => {
    const used = [...new Set(inbox.map((i) => i.chunk?.trim()).filter((h): h is string => !!h))];
    return [...used, ...extra.filter((h) => !used.includes(h))];
  }, [inbox, extra]);
  const loose = inbox.filter((i) => !i.chunk?.trim());

  const moveTo = (id: string, heading: string | null) => void mutate(db().from("items").update({ chunk: heading }).eq("id", id));

  async function group() {
    if (!loose.length) return;
    setBusy(true);
    try {
      const picks = await aiBatch(loose.map((i) => i.id), headings);
      const before = loose.map((i) => ({ id: i.id, chunk: i.chunk ?? null, work: !!i.work }));
      for (const p of picks) await mutate(db().from("items").update({ chunk: p.heading, work: p.work }).eq("id", p.id));
      const nWork = picks.filter((p) => p.work).length;
      notify({
        message: `Helm grouped ${picks.length} under ${new Set(picks.map((p) => p.heading)).size} headings, ${nWork} marked work`,
        undo: () => void Promise.all(before.map((b) => mutate(db().from("items").update({ chunk: b.chunk, work: b.work }).eq("id", b.id)))),
      });
    } catch { /* error shown */ }
    setBusy(false);
  }

  const column = (heading: string | null, list: Item[]) => {
    const key = heading ?? "";
    return (
      <section key={key || "loose"} aria-label={heading ?? "Not grouped yet"}
        onDragOver={(e) => { e.preventDefault(); setOver(key); }} onDragLeave={() => setOver(null)}
        onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/helm-item"); if (id) moveTo(id, heading); }}
        className={`w-full shrink-0 rounded-2xl border bg-white p-3 sm:w-56 ${over === key ? "border-dashed border-[var(--primary)] bg-[var(--primary-soft)]" : "border-[var(--line)]"}`}>
        <h3 className="mb-1 flex items-center justify-between text-sm font-bold text-[var(--navy)]">{heading ?? "Not grouped yet"}
          <span className="rounded bg-[var(--surface-muted)] px-1.5 text-[11px] font-semibold text-[var(--muted)]">{list.length}</span></h3>
        {list.map((i) => (
          <div key={i.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/helm-item", i.id)}
            className="mt-1.5 rounded-lg border border-[var(--line)] bg-white px-2.5 py-2 text-[13px] sm:cursor-grab">
            <div className="flex items-start gap-2"><span className="min-w-0 flex-1">{i.title}</span><WorkTag item={i} /></div>
            <select value={i.chunk ?? ""} onChange={(e) => moveTo(i.id, e.target.value || null)} aria-label={`Heading for ${i.title}`}
              className="mt-1 w-full bg-transparent text-xs text-[var(--muted)] sm:hidden">
              <option value="">Not grouped</option>
              {headings.map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
          </div>
        ))}
        {list.length === 0 && <p className="mt-1 text-xs text-[var(--muted)]">Drop items here</p>}
      </section>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[var(--navy)]">Batch</h2>
          <p className={sub}>Group like with like, the way you do on paper. No dates here. Mark each Work or Personal.</p>
        </div>
        <button type="button" onClick={() => void group()} disabled={busy || !loose.length}
          className={`inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 text-sm font-semibold text-white ${busy ? HELM_BUSY : "disabled:opacity-40"}`}>
          {busy ? <><HelmWheel /> Grouping…</> : <><Sparkles className="size-4" aria-hidden="true" />Group with Helm</>}
        </button>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
        {column(null, loose)}
        {headings.map((h) => column(h, inbox.filter((i) => i.chunk?.trim() === h)))}
        <form onSubmit={(e) => { e.preventDefault(); const h = newHeading.trim().slice(0, 40); if (h) setExtra((x) => [...x, h]); setNewHeading(""); }}
          className="flex w-full items-center gap-1.5 rounded-2xl border border-dashed border-[var(--line)] p-3 sm:w-56">
          <Plus className="size-4 text-[var(--primary)]" aria-hidden="true" />
          <input value={newHeading} onChange={(e) => setNewHeading(e.target.value)} aria-label="Add a heading" placeholder="Add a heading"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[var(--primary)] md:text-sm" />
        </form>
      </div>
    </div>
  );
}

// --- 8. Teamwork commitments ------------------------------------------------------------------------------
function NotConnected() {
  return (
    <div className={card}>
      <p className="text-sm text-[var(--navy)]">Connect Teamwork to see your commitments here and send work tasks there.</p>
      <Link href="/settings#teamwork" className="mt-2 inline-flex text-sm font-semibold text-[var(--primary)]">Settings › Teamwork</Link>
    </div>
  );
}

export function TeamworkStep({ tw }: { tw: ReturnType<typeof useTeamworkWeek> }) {
  const byProject = useMemo(() => {
    const m = new Map<string, TeamworkTask[]>();
    for (const t of tw.tasks ?? []) m.set(t.project, [...(m.get(t.project) ?? []), t]);
    return [...m.entries()];
  }, [tw.tasks]);
  const total = (tw.tasks ?? []).reduce((s, t) => s + twEst(t), 0);
  const overdue = (tw.tasks ?? []).filter((t) => t.overdue);
  const noEst = (tw.tasks ?? []).filter((t) => !t.est_min).length;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-[var(--navy)]">Teamwork commitments</h2>
        <p className={sub}>What&apos;s assigned to you this week, by project. Read only: open a task to change it in Teamwork.</p>
      </div>
      {!tw.connected && !tw.loading ? <NotConnected /> : tw.loading ? <p className={sub}><HelmWheel /> Reading Teamwork…</p> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="space-y-3">
            {tw.error && <p role="alert" className="text-sm text-[var(--danger)]">{tw.error}</p>}
            {byProject.length === 0 && !tw.error && <p className={sub}>Nothing due in Teamwork this week.</p>}
            {byProject.map(([project, tasks]) => (
              <section key={project} aria-label={project} className={card}>
                <h3 className={`${h3} flex items-center justify-between`}>{project}
                  <span className="rounded px-1.5 text-[11px] font-bold text-white" style={{ background: TW }}>Teamwork</span></h3>
                <ul className="mt-1 divide-y divide-[var(--surface-muted)]">
                  {tasks.map((t) => (
                    <li key={t.id} className="flex items-center gap-2 py-2 text-sm">
                      <a href={t.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">{t.name}</a>
                      {t.overdue ? <span className="rounded bg-[var(--danger-bg)] px-1.5 text-[11px] font-semibold text-[var(--danger)]">Overdue</span>
                        : t.due && <span className="rounded bg-[var(--surface-muted)] px-1.5 text-[11px] text-[var(--muted)]">Due {dayShort(t.due)}</span>}
                      <span className="rounded bg-[var(--surface-muted)] px-1.5 text-[11px] text-[var(--muted)]">{t.est_min ? fmtHours(t.est_min) : "no estimate"}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <aside className={card}>
            <h3 className={h3}>This week in Teamwork</h3>
            <p className="mt-1 text-4xl font-bold text-[var(--navy)]">{fmtHours(total)}</p>
            <p className={sub}>{tw.tasks?.length ?? 0} tasks assigned to you</p>
            {overdue.length > 0 && <p className="mt-2 text-sm text-[var(--danger)]">{overdue.length} overdue</p>}
            {noEst > 0 && <p className={`mt-1 ${sub}`}>{noEst} without an estimate, counted as 1h</p>}
          </aside>
        </div>
      )}
    </div>
  );
}

function dayShort(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short" });
}
