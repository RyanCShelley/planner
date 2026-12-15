"use client";

// Plan the week (Ryan's "HELM Fix" deck, 2026-12-15), the second half of the Weekly Review:
// Capture > Batch > Teamwork commitments > Time blocks > Client work (Teamwork first) > Personal.
// Batch only groups (paper-style headings in items.chunk, Work or Personal in items.work); time comes after.
// Teamwork is read here; a Teamwork task is planned into one of his work blocks in Helm only.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Mic, Plus, Sparkles } from "lucide-react";
import { DayCalendar, fmtHours } from "@/components/day-calendar";
import { ItemSheet } from "@/components/item-sheet";
import { SendToTeamwork } from "@/components/send-to-teamwork";
import { WeekPlanner } from "@/components/week-planner";
import { HELM_BUSY, HelmWheel } from "@/components/ui/helm-working";
import { addTasks } from "@/lib/auto-area";
import { db, mutate, openCapture, usePlannedTeamwork, useBlocks, useTeamworkConnection } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { aiBatch, teamworkWeek, type CalendarEvent, type TeamworkTask } from "@/lib/integrations";
import { isInbox, notify } from "@/lib/task-moves";
import type { Area, Block, Item } from "@/lib/types";

const WORK_START = 8 * 60;
const WORK_END = 16 * 60; // End the day, 4 PM
const est = (i: Item) => i.est_min ?? 30;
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
            Add {lines.length || ""} to Inbox
          </button>
        </div>
      </div>
      <div className={card}>
        <h3 className={h3}>Already in your Inbox <span className="font-medium text-[var(--muted)]">{inbox.length}</span></h3>
        {inbox.length === 0 ? <p className={`mt-1 ${sub}`}>Your Inbox is empty.</p> : (
          // Columns of up to 8 that sit side by side on a Mac, so the list never runs down the page.
          <ul aria-label="Already in your Inbox" className="mt-2 grid gap-1.5 md:grid-flow-col md:auto-cols-fr md:[grid-template-rows:repeat(var(--rows),auto)]"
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

// --- 9. Time blocks -----------------------------------------------------------------------------------------
function minutesOf(time: string | null) {
  if (!time) return null;
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}
/** Minutes of [start, end) inside the 8 AM to 4 PM workday. */
const inWorkday = (start: number, end: number) => Math.max(0, Math.min(end, WORK_END) - Math.max(start, WORK_START));
const isWeekday = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`).getUTCDay(); return d >= 1 && d <= 5; };

export function weekTime(days: string[], meetings: CalendarEvent[], blocks: Block[]) {
  let meet = 0, work = 0, personal = 0, other = 0;
  for (const d of days.filter(isWeekday)) {
    for (const e of meetings) {
      if (e.all_day || !e.start || localDay(e.start) !== d) continue;
      const s = new Date(e.start), en = new Date(e.end ?? e.start);
      meet += inWorkday(s.getHours() * 60 + s.getMinutes(), en.getHours() * 60 + en.getMinutes());
    }
    for (const b of blocks.filter((x) => x.date === d && x.start_time)) {
      const s = minutesOf(b.start_time)!;
      const m = inWorkday(s, s + b.length_min);
      if (b.kind === "work") work += m; else if (b.kind === "personal") personal += m; else other += m;
    }
  }
  const total = days.filter(isWeekday).length * (WORK_END - WORK_START);
  return { total, meet, work, personal, other, open: Math.max(0, total - meet - work - personal - other) };
}

function KindToggle({ block }: { block: Block }) {
  return (
    <div role="group" aria-label={`${block.name} is`} className="flex shrink-0 gap-1">
      {(["work", "personal"] as const).map((k) => (
        <button key={k} type="button" aria-pressed={block.kind === k}
          onClick={() => void mutate(db().from("blocks").update({ kind: block.kind === k ? null : k }).eq("id", block.id))}
          className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${block.kind === k ? (k === "work" ? "bg-[#1B5FA8] text-white" : "bg-[#3B7A2A] text-white") : "bg-[var(--surface-muted)] text-[var(--muted)]"}`}>
          {k === "work" ? "Work" : "Personal"}
        </button>
      ))}
    </div>
  );
}

export function TimeBlocksStep({ weekStart, meetings, tw, workItems, areas }: {
  weekStart: string; meetings: CalendarEvent[]; tw: ReturnType<typeof useTeamworkWeek>; workItems: Item[]; areas: Area[];
}) {
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const { blocks } = useBlocks(days[0], days[6]);
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const time = weekTime(days, meetings, blocks);
  const need = (tw.tasks ?? []).reduce((s, t) => s + twEst(t), 0) + workItems.reduce((s, i) => s + est(i), 0);
  const timed = blocks.filter((b) => b.start_time).sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-[var(--navy)]">Time blocks</h2>
        <p className={sub}>Meetings are already in. Make blocks on the calendar, then mark each Work or Personal. Workdays run 8 to 4; family time is 5 to 9.</p>
      </div>
      <div className="grid gap-3.5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <div className="space-y-3">
          <section aria-label="Accounted for" className={card}>
            <h3 className={h3}>Mon–Fri, 8 to 4</h3>
            <dl className="mt-2 space-y-1.5 text-sm">
              <Row label="Meetings" value={fmtHours(time.meet)} />
              <Row label="Work blocks" value={fmtHours(time.work)} />
              <Row label="Personal blocks" value={fmtHours(time.personal)} />
              {time.other > 0 && <Row label="Blocks not marked" value={fmtHours(time.other)} />}
              <Row label="Open" value={fmtHours(time.open)} strong />
            </dl>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[var(--surface-muted)]" aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, (time.work / Math.max(need, 1)) * 100)}%`, background: TW }} />
            </div>
            <p className={`mt-1.5 ${sub}`}>Work needs about {fmtHours(need)} (Teamwork {fmtHours((tw.tasks ?? []).reduce((s, t) => s + twEst(t), 0))} + your work items). {fmtHours(time.work)} blocked so far.</p>
          </section>
          <section aria-label="This week's blocks" className={card}>
            <h3 className={h3}>This week&apos;s blocks</h3>
            {timed.length === 0 && <p className={`mt-1 ${sub}`}>Click the calendar to make one.</p>}
            <ul className="mt-1 divide-y divide-[var(--surface-muted)]">
              {timed.map((b) => (
                <li key={b.id} className="flex items-center gap-2 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 truncate"><b className="font-semibold">{b.name}</b> <span className={sub}>{dayShort(b.date)} {b.start_time?.slice(0, 5)}</span></span>
                  <KindToggle block={b} />
                </li>
              ))}
            </ul>
          </section>
        </div>
        <DayCalendar week anchor={weekStart} onOpenItem={setOpenItem}
          className="flex h-[640px] min-h-0 min-w-0 overflow-hidden rounded-xl border border-[var(--line)] xl:h-[780px]" />
      </div>
      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
    </div>
  );
}

const Row = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className={`flex justify-between ${strong ? "font-semibold text-[var(--primary)]" : "text-[var(--navy)]"}`}><dt>{label}</dt><dd>{value}</dd></div>
);

// --- 10. Client work ----------------------------------------------------------------------------------------
export function ClientWorkStep({ weekStart, tw, workItems, areas }: { weekStart: string; tw: ReturnType<typeof useTeamworkWeek>; workItems: Item[]; areas: Area[] }) {
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const { blocks } = useBlocks(days[0], days[6]);
  const planned = usePlannedTeamwork();
  const [sending, setSending] = useState<string | null>(null);
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const workBlocks = blocks.filter((b) => b.kind === "work").sort((a, b) => (a.date + (a.start_time ?? "")).localeCompare(b.date + (b.start_time ?? "")));
  const blockLabel = (b: Block) => `${b.name} · ${dayShort(b.date)}${b.start_time ? ` ${b.start_time.slice(0, 5)}` : ""}`;
  const plannedIn = (t: TeamworkTask) => planned.find((p) => p.teamwork_task_id === t.id);

  async function plan(t: TeamworkTask, blockId: string) {
    const was = plannedIn(t);
    if (!blockId) return void (was && mutate(db().from("planned_teamwork").delete().eq("id", was.id)));
    await mutate(db().from("planned_teamwork").upsert({
      teamwork_task_id: t.id, block_id: blockId, name: t.name.slice(0, 300), project: t.project.slice(0, 200), est_min: t.est_min, url: t.url,
    }, { onConflict: "user_id,teamwork_task_id" }));
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-[var(--navy)]">Plan client work</h2>
        <p className={sub}>Teamwork first: put each task in a work block. Then send the work still in Helm to Teamwork.</p>
      </div>
      <div className="grid gap-3.5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-3">
          <section aria-label="Teamwork first" className={card}>
            <h3 className={`${h3} flex justify-between`}>Teamwork first
              <span className={sub}>{(tw.tasks ?? []).filter((t) => !plannedIn(t)).length} to place</span></h3>
            {!tw.connected && !tw.loading ? <NotConnected /> : (
              <>
                {workBlocks.length === 0 && <p className={`mt-1 ${sub}`}>Mark some blocks Work in Time blocks first.</p>}
                <ul className="mt-1 divide-y divide-[var(--surface-muted)]">
                  {(tw.tasks ?? []).map((t) => (
                    <li key={t.id} className="py-2 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate">{t.name}</span>
                        <span className="shrink-0 text-[11px] text-[var(--muted)]">{t.est_min ? fmtHours(t.est_min) : "1h?"}</span>
                      </div>
                      <select value={plannedIn(t)?.block_id ?? ""} onChange={(e) => void plan(t, e.target.value)} aria-label={`Block for ${t.name}`}
                        className="mt-1 h-8 w-full rounded-md border border-[var(--line)] bg-white px-2 text-xs text-[var(--navy)]">
                        <option value="">{t.project} · not placed</option>
                        {workBlocks.map((b) => <option key={b.id} value={b.id}>{blockLabel(b)}</option>)}
                      </select>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          <section aria-label="Work still in Helm" className={card}>
            <h3 className={h3}>Work still in Helm</h3>
            {workItems.length === 0 && <p className={`mt-1 ${sub}`}>None. Work items marked in Batch show up here.</p>}
            <ul className="mt-1 space-y-1.5">
              {workItems.map((i) => (
                <li key={i.id} className="rounded-lg border border-[var(--line)] p-2.5 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1">{i.title}</span>
                    {tw.connected && sending !== i.id && (
                      <button type="button" onClick={() => setSending(i.id)} className="shrink-0 rounded-md border px-2 py-1 text-xs font-semibold" style={{ borderColor: TW, color: TW }}>
                        Send to Teamwork
                      </button>
                    )}
                  </div>
                  {sending === i.id && <div className="mt-2"><SendToTeamwork item={i} onSent={() => setSending(null)} onCancel={() => setSending(null)} /></div>}
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="space-y-3">
          {workBlocks.length > 0 && (
            <section aria-label="Work blocks" className={card}>
              <h3 className={h3}>Work blocks</h3>
              <ul className="mt-1 grid gap-2 md:grid-cols-2">
                {workBlocks.map((b) => {
                  const inside = planned.filter((p) => p.block_id === b.id);
                  const used = inside.reduce((s, p) => s + (p.est_min ?? 60), 0);
                  return (
                    <li key={b.id} className="rounded-lg bg-[#DCEBFB] p-2.5 text-sm text-[#1B5FA8]">
                      <p className="flex justify-between font-semibold"><span className="truncate">{blockLabel(b)}</span>
                        <span className={used > b.length_min ? "text-[var(--danger)]" : ""}>{fmtHours(used)}/{fmtHours(b.length_min)}</span></p>
                      {inside.map((p) => <p key={p.id} className="truncate text-xs">{p.project} · {p.name}</p>)}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <DayCalendar week anchor={weekStart} onOpenItem={setOpenItem}
            className="flex h-[560px] min-h-0 min-w-0 overflow-hidden rounded-xl border border-[var(--line)]" />
        </div>
      </div>
      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
    </div>
  );
}

// --- 11. Personal -------------------------------------------------------------------------------------------
export function PersonalStep({ weekStart, meetings, areas, items }: { weekStart: string; meetings: CalendarEvent[]; areas: Area[]; items: Item[] }) {
  const pile = useMemo(() => items.filter((i) => !i.done_at && !i.work && !i.due_date && !i.block_id && !i.someday && i.area_id), [items]);
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-[var(--navy)]">Plan personal</h2>
        <p className={sub}>Your personal work into personal blocks or times. Drag back to the pile to unschedule.</p>
      </div>
      <WeekPlanner weekStart={weekStart} meetings={meetings} areas={areas} items={items} pile={pile} />
    </div>
  );
}

function localDay(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function dayShort(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short" });
}
