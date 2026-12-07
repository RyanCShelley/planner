"use client";

import { stripHtml } from "@/lib/text";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { db, mutate, openAskHelm, openCapture, useAreas, useBlocks, useGoals, useItems, useLifePlanDocs, useMilestones, useNotes, useProjects } from "@/lib/data";
import { addTasks } from "@/lib/auto-area";
import { addDays, today } from "@/lib/dates";
import { askHelm, fetchCalendarEvents, syncSlot, type CalendarEvent } from "@/lib/integrations";
import { Scorecard } from "@/components/review-scorecard";
import { deleteTask, INBOX, isInbox, isSomeday, moveTask, nextWeek, SOMEDAY } from "@/lib/task-moves";
import { HELM_BUSY, HelmWorkingLabel } from "@/components/ui/helm-working";

const STEPS = [
  "Last Week's Scorecard",
  "Life Plan & Resolutions",
  "Gather Loose Ends",
  "Process Inbox",
  "Process Notes",
  "Past Meetings",
  "Upcoming Meetings",
  "Review Projects",
  "Someday / Maybe",
  "Chunk & Calendar",
  "Full Week & Launch",
] as const;

function mondayOfWeek(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}


/** "Tue, Nov 24 · 10:00 AM" in the viewer's own time zone. */
function meetingWhen(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${day} · ${time}`;
}

/** Real meetings only, one row per meeting even when it sits on several calendars, oldest first. */
function onlyMeetings(events: CalendarEvent[], from: Date, to: Date): CalendarEvent[] {
  const seen = new Set<string>();
  return events
    .filter((e) => e.meeting && new Date(e.start) >= from && new Date(e.start) < to)
    .filter((e) => {
      const key = `${e.title}|${e.start}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}

function MeetingRow({ event, label, verb }: { event: CalendarEvent; label: string; verb: string }) {
  const [state, setState] = useState<"idle" | "saving" | "added">("idle");
  async function add() {
    setState("saving");
    const when = new Date(event.start).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const ok = await addTasks({ title: `${verb}: ${event.title} (${when})` });
    setState(ok ? "added" : "idle");
  }
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
      <div className="min-w-0">
        <div className="truncate font-medium text-[var(--navy)]">{event.title}</div>
        <div className="text-xs text-[var(--muted)]">{meetingWhen(event.start)}</div>
      </div>
      {state === "added" ? (
        <Link href="/inbox" className="shrink-0 rounded-lg px-3 py-1 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary-soft)]">
          ✓ Added to Inbox
        </Link>
      ) : (
        <button
          onClick={add}
          disabled={state === "saving"}
          className="shrink-0 rounded-lg border border-[var(--line)] px-3 py-1 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)] disabled:opacity-50"
        >
          {state === "saving" ? "Adding…" : label}
        </button>
      )}
    </div>
  );
}

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = ["6 AM", "7 AM", "8 AM", "9 AM", "10 AM", "11 AM", "12 PM", "1 PM", "2 PM", "3 PM", "4 PM", "5 PM"];
const STORAGE_KEY = "helm:review:step:v3";
// Older paused reviews used other numbering: v1 had no scorecard (B8), v2 had no Process Inbox step.
const OLD_STORAGE_KEY = "helm:review:step";
const V2_STORAGE_KEY = "helm:review:step:v2";

export default function ReviewPage() {
  const [step, setStep] = useState(1);
  const [looseText, setLooseText] = useState("");
  const [aiActions, setAiActions] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);
  const [pastEvents, setPastEvents] = useState<CalendarEvent[]>([]);
  const [nextEvents, setNextEvents] = useState<CalendarEvent[]>([]);
  const [selectedPileId, setSelectedPileId] = useState<string | null>(null);
  const [pausedMsg, setPausedMsg] = useState<string | null>(null);

  const t = today();
  const thisMon = mondayOfWeek(t);
  const nextMon = addDays(thisMon, 7);
  const nextSun = addDays(nextMon, 6);

  const { areas } = useAreas();
  const { items } = useItems({ open: false });
  const { goals } = useGoals();
  const { milestones } = useMilestones();
  const { projects } = useProjects();
  const { notes } = useNotes();
  const { docs } = useLifePlanDocs();
  const { blocks } = useBlocks(nextMon, nextSun);

  useEffect(() => {
    const old = window.localStorage.getItem(OLD_STORAGE_KEY);
    if (old) {
      window.localStorage.removeItem(OLD_STORAGE_KEY);
      if (!window.localStorage.getItem(V2_STORAGE_KEY)) window.localStorage.setItem(V2_STORAGE_KEY, String(Number(old) + 1));
    }
    const v2 = window.localStorage.getItem(V2_STORAGE_KEY);
    if (v2) {
      window.localStorage.removeItem(V2_STORAGE_KEY);
      const n2 = Number(v2);
      if (!window.localStorage.getItem(STORAGE_KEY)) window.localStorage.setItem(STORAGE_KEY, String(n2 >= 4 ? n2 + 1 : n2));
    }
    const n = Number(window.localStorage.getItem(STORAGE_KEY));
    if (n >= 1 && n <= STEPS.length) setStep(n);
  }, []);

  // Past: the last 7 days up to now. Upcoming: from now through the end of next week.
  useEffect(() => {
    const now = new Date();
    const [y, m, d] = t.split("-").map(Number);
    const weekAgo = new Date(y, m - 1, d - 7);
    const [ny, nm, nd] = nextSun.split("-").map(Number);
    const afterNextSun = new Date(ny, nm - 1, nd + 1);
    fetchCalendarEvents(addDays(t, -7), t)
      .then((r) => setPastEvents(onlyMeetings(r.events, weekAgo, now)))
      .catch(() => {});
    fetchCalendarEvents(t, nextSun)
      .then((r) => setNextEvents(onlyMeetings(r.events, now, afterNextSun)))
      .catch(() => {});
  }, [t, nextSun]);

  const openItems = useMemo(() => items.filter((i) => !i.done_at), [items]);
  const inboxItems = useMemo(() => openItems.filter(isInbox), [openItems]);
  const somedayItems = useMemo(() => openItems.filter(isSomeday), [openItems]);
  // The planning pile: unscheduled work with an area, not parked in Someday / Maybe,
  // plus what Process Inbox planned for next week (a week window, not yet given a day).
  const unscheduledItems = useMemo(() => openItems.filter((i) =>
    (!i.due_date && !i.block_id && !i.someday && i.area_id) || (i.due_window === "week" && i.due_date === nextSun)), [openItems, nextSun]);
  const activeProjects = useMemo(() => projects.filter((p) => p.status !== "done"), [projects]);

  const resDoc = docs.find((d) => d.slug === "resolutions");
  const tgrDoc = docs.find((d) => d.slug === "think_and_grow_rich");

  function pauseAndSave() {
    window.localStorage.setItem(STORAGE_KEY, String(step));
    setPausedMsg(`Saved at Step ${step}`);
    setTimeout(() => setPausedMsg(null), 2200);
  }

  async function addLoose() {
    const title = looseText.trim();
    if (!title) return;
    setLooseText("");
    await addTasks({ title });
  }

  async function scanNotes() {
    setScanning(true);
    try {
      const sample = notes
        .slice(0, 8)
        .map((n) => `${n.title}: ${stripHtml(n.body).slice(0, 180)}`)
        .join("\n");
      const ans = await askHelm(
        `Scan these recent notes and list any concrete follow-up actions I might have missed, one short action per line without bullets:\n${sample || "No notes yet."}`,
      );
      const parsed = ans
        .split("\n")
        .map((l) => l.replace(/^[-•*\d.)\s]+/, "").trim())
        .filter(Boolean);
      setAiActions(parsed);
    } catch {
      setAiActions([]);
    } finally {
      setScanning(false);
    }
  }

  async function placePileItem(date: string, hour24: number) {
    const chosen = unscheduledItems.find((i) => i.id === selectedPileId) ?? unscheduledItems[0];
    if (!chosen) return;
    const part = hour24 < 12 ? "morning" : hour24 < 17 ? "afternoon" : "evening";
    const hh = String(hour24).padStart(2, "0");
    const { data } = await db()
      .from("blocks")
      .insert({
        date,
        name: chosen.title,
        part_of_day: part,
        length_min: 60,
        start_time: `${hh}:00:00`,
        area_id: chosen.area_id,
        project_id: chosen.project_id,
      })
      .select("id")
      .single();
    if (data) {
      await mutate(db().from("items").update({ due_date: date, block_id: data.id }).eq("id", chosen.id));
      void syncSlot(data.id); // busy on Google Calendar too
    }
    setSelectedPileId(null);
  }

  function renderWeekGrid(interactive: boolean) {
    const weekDates = Array.from({ length: 7 }, (_, i) => addDays(nextMon, i));
    return (
      <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-white">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-[54px_repeat(7,1fr)] border-b border-[var(--line)] bg-[var(--surface)] text-center text-xs font-semibold text-[var(--navy)]">
            <div className="p-2 text-[var(--muted)]">Time</div>
            {weekDates.map((d, i) => (
              <div key={d} className="border-l border-[var(--line)] p-2">
                {DAY_LABELS[i]} {d.slice(8)}
              </div>
            ))}
          </div>
          {HOURS.map((hr, hIdx) => {
            const hour24 = hIdx + 6;
            return (
              <div key={hr} className="grid min-h-11 grid-cols-[54px_repeat(7,1fr)] border-b border-[var(--line)]">
                <div className="pr-2 pt-1 text-right text-[11px] text-[var(--muted)]">{hr}</div>
                {weekDates.map((d) => {
                  const dayEvents = nextEvents.filter(
                    (e) => e.start?.startsWith(d) && !e.all_day && new Date(e.start).getHours() === hour24,
                  );
                  const dayBlocks = blocks.filter(
                    (b) => b.date === d && b.start_time && parseInt(b.start_time.slice(0, 2), 10) === hour24,
                  );
                  return (
                    <div
                      key={d}
                      onClick={() => interactive && placePileItem(d, hour24)}
                      className={`space-y-1 border-l border-[var(--line)] p-1 ${
                        interactive ? "cursor-pointer hover:bg-[var(--primary-soft)]/50" : ""
                      }`}
                    >
                      {dayEvents.map((e) => (
                        <div
                          key={e.id}
                          className="truncate rounded border-l-2 border-[var(--sun-strong)] bg-[var(--primary-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--navy)]"
                        >
                          {e.title}
                        </div>
                      ))}
                      {dayBlocks.map((b) => (
                        <div
                          key={b.id}
                          className="truncate rounded border-l-2 border-[var(--primary)] bg-[var(--primary-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--primary)]"
                        >
                          {b.name}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[var(--navy)]">Weekly Review</h1>
          <p className="text-xs text-[var(--muted)]">Week of {nextMon} (Mon–Sun)</p>
        </div>
        <div className="flex items-center gap-2">
          {pausedMsg && <span className="text-xs font-medium text-[var(--primary)]">✓ {pausedMsg}</span>}
          <button
            onClick={pauseAndSave}
            className="rounded-full border border-[var(--line)] bg-[var(--surface-muted)] px-3.5 py-1.5 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)]"
          >
            Pause &amp; Save
          </button>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <nav className="flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
          {STEPS.map((label, idx) => {
            const n = idx + 1;
            const active = step === n;
            const done = step > n;
            return (
              <button
                key={label}
                onClick={() => setStep(n)}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-medium transition ${
                  active
                    ? "border-[var(--primary)] bg-white font-semibold text-[var(--navy)] shadow-xs"
                    : "border-transparent bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--navy)]"
                }`}
              >
                <span
                  className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                    active ? "bg-[var(--primary)] text-white" : done ? "bg-[var(--sun-strong)] text-white" : "bg-[var(--line)] text-[var(--navy)]"
                  }`}
                >
                  {n}
                </span>
                {label}
              </button>
            );
          })}
        </nav>

        <section className="rounded-2xl border border-[var(--line)] bg-white p-6">
          {step === 1 && <Scorecard areas={areas} goals={goals} projects={projects} />}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold text-[var(--navy)]">2. Life Plan, Resolutions &amp; Vision</h2>
              <div className="rounded-xl border border-[var(--line)] border-l-4 border-l-[var(--primary)] bg-white p-4">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Mission &amp; Resolutions</span>
                  <span className="rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--primary)]">
                    {areas.length} Areas
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-[var(--text)]">
                  {resDoc?.body ? stripHtml(resDoc.body).slice(0, 320) : "Add your Mission & Resolutions in Life Plan."}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-white p-4">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Think &amp; Grow Rich — Financial Focus
                </div>
                <p className="text-sm leading-relaxed text-[var(--navy)]">
                  {tgrDoc?.body ? stripHtml(tgrDoc.body).slice(0, 320) : "Define your Financial Focus in Life Plan."}
                </p>
              </div>
              <Link
                href="/areas"
                className="inline-flex rounded-lg border border-[var(--line)] px-3.5 py-2 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)]"
              >
                Open Full Life Plan →
              </Link>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold text-[var(--navy)]">3. Gather All Loose Ends</h2>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => openCapture("voice")}
                    className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)]"
                  >
                    🎤 Voice
                  </button>
                  <button
                    onClick={() => openCapture("photo")}
                    className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)]"
                  >
                    📷 Photo
                  </button>
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  value={looseText}
                  onChange={(e) => setLooseText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addLoose()}
                  placeholder="Add loose paper, thought, or leftover item…"
                  className="flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-sm outline-none focus:border-[var(--primary)] focus:bg-white"
                />
                <button onClick={addLoose} className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-medium text-white">
                  + Add
                </button>
              </div>
              <div className="space-y-2">
                {inboxItems.map((i) => (
                  <div key={i.id} className="rounded-xl border border-[var(--line)] px-3.5 py-2.5 text-sm text-[var(--text)]">
                    {i.title}
                  </div>
                ))}
                {inboxItems.length === 0 && <p className="text-sm text-[var(--muted)]">Inbox is clear.</p>}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold text-[var(--navy)]">4. Process Inbox</h2>
                <Link href="/inbox" className="text-xs font-medium text-[var(--primary)]">
                  Open Inbox →
                </Link>
              </div>
              <p className="text-sm text-[var(--muted)]">Decide each one: plan it for next week, park it in Someday / Maybe, or let it go.</p>
              {inboxItems.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">Inbox is clear.</p>
              ) : (
                inboxItems.map((i) => (
                  <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
                    <div className="min-w-0 font-medium text-[var(--navy)]">{i.title}</div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => moveTask(i, nextWeek(t), "Planned for next week")}
                        className="rounded-lg bg-[var(--primary)] px-3 py-1 text-xs font-medium text-white"
                      >
                        Next Week
                      </button>
                      <button
                        onClick={() => moveTask(i, SOMEDAY)}
                        className="rounded-lg border border-[var(--line)] px-3 py-1 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)]"
                      >
                        Someday
                      </button>
                      <button
                        onClick={() => deleteTask(i)}
                        className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-xs text-[var(--danger)]"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold text-[var(--navy)]">5. Process Notes for Missed Actions</h2>
                <button
                  onClick={scanNotes}
                  disabled={scanning}
                  className={`rounded-full border border-[var(--sun-strong)] bg-[var(--primary-soft)] px-4 py-1.5 text-xs font-medium text-[var(--navy)] hover:opacity-90 disabled:opacity-50 ${scanning ? HELM_BUSY : ""}`}
                >
                  {scanning ? <HelmWorkingLabel label="Scanning notes…" /> : "✦ Ask Helm to Scan Notes"}
                </button>
              </div>
              {aiActions.length > 0 && (
                <div className="space-y-2">
                  {aiActions.map((act, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--sun-strong)]/50 bg-[var(--primary-soft)]/60 px-4 py-2.5 text-sm">
                      <span className="text-[var(--navy)]">{act}</span>
                      <div className="flex shrink-0 gap-1.5">
                        <button
                          onClick={async () => {
                            await addTasks({ title: act });
                            setAiActions((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          className="rounded-lg bg-[var(--primary)] px-2.5 py-1 text-xs font-medium text-white"
                        >
                          Add to Pile
                        </button>
                        <button
                          onClick={() => setAiActions((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1 text-xs text-[var(--muted)]"
                        >
                          Ignore
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="space-y-2">
                {notes.slice(0, 6).map((n) => (
                  <div key={n.id} className="rounded-xl border border-[var(--line)] px-4 py-3">
                    <div className="text-sm font-semibold text-[var(--navy)]">{n.title}</div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-[var(--muted)]">{stripHtml(n.body) || "Empty note"}</p>
                  </div>
                ))}
                {notes.length === 0 && <p className="text-sm text-[var(--muted)]">No recent notes.</p>}
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-3">
              <h2 className="text-xl font-semibold text-[var(--navy)]">6. Past Week’s Meetings</h2>
              {pastEvents.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No meetings with other people in the last 7 days.</p>
              ) : (
                pastEvents.map((e) => <MeetingRow key={e.id} event={e} label="+ Add Follow-up" verb="Follow up" />)
              )}
            </div>
          )}

          {step === 7 && (
            <div className="space-y-3">
              <h2 className="text-xl font-semibold text-[var(--navy)]">7. Upcoming Meetings</h2>
              {nextEvents.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No meetings with other people between now and the end of next week.</p>
              ) : (
                nextEvents.map((e) => <MeetingRow key={e.id} event={e} label="+ Add Prep Task" verb="Prep" />)
              )}
            </div>
          )}

          {step === 8 && (
            <div className="space-y-3">
              <h2 className="text-xl font-semibold text-[var(--navy)]">8. Review Projects</h2>
              {activeProjects.map((p) => {
                // Milestones are fixed goalposts; use the project goal's where it has any, else done/total actions.
                const goalId = goals.find((g) => g.project_id === p.id)?.id;
                const pMilestones = milestones.filter((m) => m.goal_id === goalId);
                const pItems = items.filter((i) => i.project_id === p.id);
                const byMilestones = pMilestones.length > 0;
                const total = byMilestones ? pMilestones.length : pItems.length;
                const done = byMilestones ? pMilestones.filter((m) => m.done_at).length : pItems.filter((i) => i.done_at).length;
                const pct = total ? Math.round((done / total) * 100) : 0;
                return (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    className="block rounded-xl border border-[var(--line)] p-4 transition hover:border-[var(--primary)]"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-medium text-[var(--navy)]">{p.title}</span>
                      <span className="rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--primary)]">
                        {done}/{total}{byMilestones ? " milestones" : ""} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--primary-soft)]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          background: "var(--primary)",
                        }}
                      />
                    </div>
                  </Link>
                );
              })}
              {activeProjects.length === 0 && <p className="text-sm text-[var(--muted)]">No active projects.</p>}
            </div>
          )}

          {step === 9 && (
            <div className="space-y-3">
              <h2 className="text-xl font-semibold text-[var(--navy)]">9. Someday / Maybe</h2>
              {somedayItems.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">Nothing parked. Mark a task Someday / Maybe from its row menu or the Process Inbox step.</p>
              ) : (
                somedayItems.map((i) => {
                  const daysOld = Math.max(0, Math.round((Date.now() - new Date(i.created_at).getTime()) / 86400000));
                  return (
                    <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-4 py-3 text-sm">
                      <div>
                        <div className="font-medium text-[var(--navy)]">{i.title}</div>
                        <div className="text-[11px] text-[var(--muted)]">Parked {daysOld}d ago</div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => moveTask(i, nextWeek(t), "Planned for next week")}
                          className="rounded-lg bg-[var(--primary)] px-3 py-1 text-xs font-medium text-white"
                        >
                          Activate This Week
                        </button>
                        <button
                          onClick={() => moveTask(i, INBOX)}
                          className="rounded-lg border border-[var(--line)] px-3 py-1 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)]"
                        >
                          Back to Inbox
                        </button>
                        <button
                          onClick={() => deleteTask(i)}
                          className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-xs text-[var(--danger)]"
                        >
                          Discard
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {step === 10 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold text-[var(--navy)]">10. Chunk &amp; Calendar (Mon–Sun)</h2>
                <button
                  onClick={() =>
                    openAskHelm(
                      `Suggest where to fit these unscheduled actions into next week (${nextMon} to ${nextSun}): ${unscheduledItems.map((i) => i.title).join(", ")}`,
                    )
                  }
                  className="rounded-full border border-[var(--sun-strong)] bg-[var(--primary-soft)] px-3.5 py-1 text-xs font-medium text-[var(--navy)]"
                >
                  ✦ Suggest Fit
                </button>
              </div>
              <div className="grid gap-4 xl:grid-cols-[220px_1fr]">
                <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Unscheduled Pile ({unscheduledItems.length})
                  </div>
                  {unscheduledItems.length === 0 ? (
                    <p className="text-xs text-[var(--muted)]">All actions scheduled.</p>
                  ) : (
                    unscheduledItems.map((i) => (
                      <button
                        key={i.id}
                        onClick={() => setSelectedPileId(i.id)}
                        className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition ${
                          selectedPileId === i.id
                            ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--navy)]"
                            : "border-[var(--line)] bg-white text-[var(--text)] hover:border-[var(--primary)]"
                        }`}
                      >
                        {i.title}
                      </button>
                    ))
                  )}
                </div>
                {renderWeekGrid(true)}
              </div>
            </div>
          )}

          {step === 11 && (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold text-[var(--navy)]">11. Full Week &amp; Launch (Mon–Sun)</h2>
              {renderWeekGrid(false)}
              <div className="flex justify-end">
                <Link
                  href="/actions"
                  onClick={() => window.localStorage.removeItem(STORAGE_KEY)}
                  className="rounded-xl bg-[var(--primary)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--primary-hover)]"
                >
                  Set Week in Motion ✓
                </Link>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between border-t border-[var(--line)] pt-4">
            <button
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              disabled={step === 1}
              className="rounded-lg border border-[var(--line)] px-3.5 py-1.5 text-xs font-medium text-[var(--navy)] disabled:opacity-30"
            >
              ← Back
            </button>
            <span className="text-xs text-[var(--muted)]">Step {step} of {STEPS.length}</span>
            <button
              onClick={() => setStep((s) => Math.min(STEPS.length, s + 1))}
              disabled={step === STEPS.length}
              className="rounded-lg bg-[var(--primary)] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-30"
            >
              Next →
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
