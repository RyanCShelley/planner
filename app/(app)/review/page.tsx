"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { completeItem, db, mutate, openAskHelm, openCapture, useAreas, useBlocks, useItems, useLifePlanDocs, useNotes, useProjects } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { askHelm, fetchCalendarEvents, type CalendarEvent } from "@/lib/integrations";

const STEPS = [
  "Life Plan & Resolutions",
  "Gather Loose Ends",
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

function stripHtml(html: string) {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = ["6 AM", "7 AM", "8 AM", "9 AM", "10 AM", "11 AM", "12 PM", "1 PM", "2 PM", "3 PM", "4 PM", "5 PM"];
const STORAGE_KEY = "helm:review:step";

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
  const { projects } = useProjects();
  const { notes } = useNotes();
  const { docs } = useLifePlanDocs();
  const { blocks } = useBlocks(nextMon, nextSun);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const n = Number(saved);
      if (n >= 1 && n <= 9) setStep(n);
    }
  }, []);

  useEffect(() => {
    fetchCalendarEvents(addDays(t, -7), t).then((r) => setPastEvents(r.events)).catch(() => {});
    fetchCalendarEvents(nextMon, nextSun).then((r) => setNextEvents(r.events)).catch(() => {});
  }, [t, nextMon, nextSun]);

  const openItems = useMemo(() => items.filter((i) => !i.done_at), [items]);
  const inboxItems = useMemo(() => openItems.filter((i) => !i.due_date && !i.block_id), [openItems]);
  const unscheduledItems = useMemo(() => openItems.filter((i) => !i.due_date && i.area_id), [openItems]);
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
    await mutate(db().from("items").insert({ title }));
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
    }
    setSelectedPileId(null);
  }

  function renderWeekGrid(interactive: boolean) {
    const weekDates = Array.from({ length: 7 }, (_, i) => addDays(nextMon, i));
    return (
      <div className="overflow-x-auto rounded-xl border border-[#E4E7E5] bg-white">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-[54px_repeat(7,1fr)] border-b border-[#E4E7E5] bg-[#FAFAF8] text-center text-xs font-semibold text-[#0B2436]">
            <div className="p-2 text-[#64716D]">Time</div>
            {weekDates.map((d, i) => (
              <div key={d} className="border-l border-[#E4E7E5] p-2">
                {DAY_LABELS[i]} {d.slice(8)}
              </div>
            ))}
          </div>
          {HOURS.map((hr, hIdx) => {
            const hour24 = hIdx + 6;
            return (
              <div key={hr} className="grid min-h-11 grid-cols-[54px_repeat(7,1fr)] border-b border-[#EEF0F1]">
                <div className="pr-2 pt-1 text-right text-[11px] text-[#64716D]">{hr}</div>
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
                      className={`space-y-1 border-l border-[#EEF0F1] p-1 ${
                        interactive ? "cursor-pointer hover:bg-[#EAF1EF]/50" : ""
                      }`}
                    >
                      {dayEvents.map((e) => (
                        <div
                          key={e.id}
                          className="truncate rounded border-l-2 border-[#B69B6C] bg-[#F8F5EF] px-1.5 py-0.5 text-[11px] font-medium text-[#0B2436]"
                        >
                          {e.title}
                        </div>
                      ))}
                      {dayBlocks.map((b) => (
                        <div
                          key={b.id}
                          className="truncate rounded border-l-2 border-[#1F4D45] bg-[#EAF1EF] px-1.5 py-0.5 text-[11px] font-medium text-[#1F4D45]"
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
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E7E5] pb-4">
        <div>
          <h1 className="font-serif text-[26px] font-semibold tracking-tight text-[#0B2436]">Weekly Review</h1>
          <p className="text-xs text-[#64716D]">Week of {nextMon} (Mon–Sun)</p>
        </div>
        <div className="flex items-center gap-2">
          {pausedMsg && <span className="text-xs font-medium text-[#1F4D45]">✓ {pausedMsg}</span>}
          <button
            onClick={pauseAndSave}
            className="rounded-full border border-[#E4E7E5] bg-[#F8F8F6] px-3.5 py-1.5 text-xs font-medium text-[#0B2436] hover:bg-[#F3F6F5]"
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
                    ? "border-[#1F4D45] bg-white font-semibold text-[#0B2436] shadow-xs"
                    : "border-transparent bg-[#FAFAF8] text-[#64716D] hover:text-[#0B2436]"
                }`}
              >
                <span
                  className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                    active ? "bg-[#1F4D45] text-white" : done ? "bg-[#B69B6C] text-white" : "bg-[#E4E7E5] text-[#0B2436]"
                  }`}
                >
                  {n}
                </span>
                {label}
              </button>
            );
          })}
        </nav>

        <section className="rounded-2xl border border-[#E4E7E5] bg-white p-6">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="font-serif text-xl font-semibold text-[#0B2436]">1. Life Plan, Resolutions &amp; Vision</h2>
              <div className="rounded-xl border border-[#E4E7E5] border-l-4 border-l-[#B69B6C] bg-[#FAFAF8] p-4">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#64716D]">
                  Think &amp; Grow Rich — Financial Focus
                </div>
                <p className="font-serif text-sm leading-relaxed text-[#0B2436]">
                  {tgrDoc?.body ? stripHtml(tgrDoc.body).slice(0, 320) : "Define your Financial Focus in Life Plan."}
                </p>
              </div>
              <div className="rounded-xl border border-[#E4E7E5] bg-white p-4">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[#64716D]">Mission &amp; Resolutions</span>
                  <span className="rounded-full bg-[#EAF1EF] px-2.5 py-0.5 text-[11px] font-medium text-[#1F4D45]">
                    {areas.length} Areas
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-[#252825]">
                  {resDoc?.body ? stripHtml(resDoc.body).slice(0, 320) : "Add your Mission & Resolutions in Life Plan."}
                </p>
              </div>
              <Link
                href="/areas"
                className="inline-flex rounded-lg border border-[#E4E7E5] px-3.5 py-2 text-xs font-medium text-[#0B2436] hover:bg-[#F3F6F5]"
              >
                Open Full Life Plan →
              </Link>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-xl font-semibold text-[#0B2436]">2. Gather All Loose Ends</h2>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => openCapture("voice")}
                    className="rounded-full border border-[#E4E7E5] bg-[#FAFAF8] px-3 py-1 text-xs font-medium text-[#0B2436] hover:bg-[#F3F6F5]"
                  >
                    🎤 Voice
                  </button>
                  <button
                    onClick={() => openCapture("photo")}
                    className="rounded-full border border-[#E4E7E5] bg-[#FAFAF8] px-3 py-1 text-xs font-medium text-[#0B2436] hover:bg-[#F3F6F5]"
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
                  className="flex-1 rounded-xl border border-[#E4E7E5] bg-[#FAFAF8] px-3.5 py-2 text-sm outline-none focus:border-[#1F4D45] focus:bg-white"
                />
                <button onClick={addLoose} className="rounded-xl bg-[#1F4D45] px-4 py-2 text-xs font-medium text-white">
                  + Add
                </button>
              </div>
              <div className="space-y-2">
                {inboxItems.map((i) => (
                  <div key={i.id} className="flex items-center gap-3 rounded-xl border border-[#E4E7E5] px-3.5 py-2.5 text-sm text-[#252825]">
                    <button
                      type="button"
                      aria-label={`Mark ${i.title} done`}
                      onClick={() => completeItem(i.id)}
                      className="grid size-5 shrink-0 place-items-center rounded-[5px] border-[1.75px] border-[#9AA5A0] bg-white text-transparent transition hover:border-[#1F4D45] hover:bg-[#EAF1EF] hover:text-[#1F4D45]"
                    >
                      <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                        <path d="M2.5 6.2 5 8.7 9.5 3.5" />
                      </svg>
                    </button>
                    <span className="flex-1">{i.title}</span>
                  </div>
                ))}
                {inboxItems.length === 0 && <p className="text-sm text-[#64716D]">Inbox is clear.</p>}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-xl font-semibold text-[#0B2436]">3. Process Notes for Missed Actions</h2>
                <button
                  onClick={scanNotes}
                  disabled={scanning}
                  className="rounded-full border border-[#B69B6C] bg-[#F8F5EF] px-4 py-1.5 text-xs font-medium text-[#0B2436] hover:opacity-90 disabled:opacity-50"
                >
                  {scanning ? "Scanning…" : "✦ Ask Helm to Scan Notes"}
                </button>
              </div>
              {aiActions.length > 0 && (
                <div className="space-y-2">
                  {aiActions.map((act, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-3 rounded-xl border border-[#B69B6C]/50 bg-[#F8F5EF]/60 px-4 py-2.5 text-sm">
                      <span className="text-[#0B2436]">{act}</span>
                      <div className="flex shrink-0 gap-1.5">
                        <button
                          onClick={async () => {
                            await mutate(db().from("items").insert({ title: act }));
                            setAiActions((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          className="rounded-lg bg-[#1F4D45] px-2.5 py-1 text-xs font-medium text-white"
                        >
                          Add to Pile
                        </button>
                        <button
                          onClick={() => setAiActions((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg border border-[#E4E7E5] bg-white px-2.5 py-1 text-xs text-[#64716D]"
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
                  <div key={n.id} className="rounded-xl border border-[#E4E7E5] px-4 py-3">
                    <div className="text-sm font-semibold text-[#0B2436]">{n.title}</div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-[#64716D]">{stripHtml(n.body) || "Empty note"}</p>
                  </div>
                ))}
                {notes.length === 0 && <p className="text-sm text-[#64716D]">No recent notes.</p>}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <h2 className="font-serif text-xl font-semibold text-[#0B2436]">4. Past Week’s Meetings</h2>
              {pastEvents.length === 0 ? (
                <p className="text-sm text-[#64716D]">No past Google Calendar meetings loaded.</p>
              ) : (
                pastEvents.map((e) => (
                  <div key={e.id} className="flex items-center justify-between rounded-xl border border-[#E4E7E5] px-4 py-3 text-sm">
                    <span className="font-medium text-[#0B2436]">{e.title}</span>
                    <button
                      onClick={() => mutate(db().from("items").insert({ title: `Follow up: ${e.title}` }))}
                      className="rounded-lg border border-[#E4E7E5] px-3 py-1 text-xs font-medium text-[#0B2436] hover:bg-[#F3F6F5]"
                    >
                      + Add Follow-up
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              <h2 className="font-serif text-xl font-semibold text-[#0B2436]">5. Upcoming Meetings</h2>
              {nextEvents.length === 0 ? (
                <p className="text-sm text-[#64716D]">No upcoming Google Calendar meetings loaded.</p>
              ) : (
                nextEvents.map((e) => (
                  <div key={e.id} className="flex items-center justify-between rounded-xl border border-[#E4E7E5] px-4 py-3 text-sm">
                    <span className="font-medium text-[#0B2436]">{e.title}</span>
                    <button
                      onClick={() => mutate(db().from("items").insert({ title: `Prep: ${e.title}` }))}
                      className="rounded-lg bg-[#1F4D45] px-3 py-1 text-xs font-medium text-white"
                    >
                      + Add Prep Task
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {step === 6 && (
            <div className="space-y-3">
              <h2 className="font-serif text-xl font-semibold text-[#0B2436]">6. Review Projects</h2>
              {activeProjects.map((p) => {
                const pItems = items.filter((i) => i.project_id === p.id);
                const done = pItems.filter((i) => i.done_at).length;
                const pct = pItems.length ? Math.round((done / pItems.length) * 100) : 0;
                return (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    className="block rounded-xl border border-[#E4E7E5] p-4 transition hover:border-[#1F4D45]"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-medium text-[#0B2436]">{p.title}</span>
                      <span className="rounded-full bg-[#EAF1EF] px-2.5 py-0.5 text-xs font-semibold text-[#1F4D45]">
                        {done}/{pItems.length} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F3F6F5]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          background: "linear-gradient(90deg, #DCD5C3 0%, #B69B6C 50%, #1F4D45 100%)",
                        }}
                      />
                    </div>
                  </Link>
                );
              })}
              {activeProjects.length === 0 && <p className="text-sm text-[#64716D]">No active projects.</p>}
            </div>
          )}

          {step === 7 && (
            <div className="space-y-3">
              <h2 className="font-serif text-xl font-semibold text-[#0B2436]">7. Someday / Maybe</h2>
              {unscheduledItems.length === 0 ? (
                <p className="text-sm text-[#64716D]">No parked items.</p>
              ) : (
                unscheduledItems.map((i) => {
                  const daysOld = Math.max(0, Math.round((Date.now() - new Date(i.created_at).getTime()) / 86400000));
                  return (
                    <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E7E5] px-4 py-3 text-sm">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          aria-label={`Mark ${i.title} done`}
                          onClick={() => completeItem(i.id)}
                          className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-[5px] border-[1.75px] border-[#9AA5A0] bg-white text-transparent transition hover:border-[#1F4D45] hover:bg-[#EAF1EF] hover:text-[#1F4D45]"
                        >
                          <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                            <path d="M2.5 6.2 5 8.7 9.5 3.5" />
                          </svg>
                        </button>
                        <div>
                          <div className="font-medium text-[#0B2436]">{i.title}</div>
                          <div className="text-[11px] text-[#64716D]">Parked {daysOld}d ago</div>
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => mutate(db().from("items").update({ due_date: nextMon }).eq("id", i.id))}
                          className="rounded-lg bg-[#1F4D45] px-3 py-1 text-xs font-medium text-white"
                        >
                          Activate This Week
                        </button>
                        <button
                          onClick={() => mutate(db().from("items").delete().eq("id", i.id))}
                          className="rounded-lg border border-[#E4E7E5] px-2.5 py-1 text-xs text-[#B4422D]"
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

          {step === 8 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif text-xl font-semibold text-[#0B2436]">8. Chunk &amp; Calendar (Mon–Sun)</h2>
                <button
                  onClick={() =>
                    openAskHelm(
                      `Suggest where to fit these unscheduled actions into next week (${nextMon} to ${nextSun}): ${unscheduledItems.map((i) => i.title).join(", ")}`,
                    )
                  }
                  className="rounded-full border border-[#B69B6C] bg-[#F8F5EF] px-3.5 py-1 text-xs font-medium text-[#0B2436]"
                >
                  ✦ Suggest Fit
                </button>
              </div>
              <div className="grid gap-4 xl:grid-cols-[220px_1fr]">
                <div className="space-y-2 rounded-xl border border-[#E4E7E5] bg-[#FAFAF8] p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#64716D]">
                    Unscheduled Pile ({unscheduledItems.length})
                  </div>
                  {unscheduledItems.length === 0 ? (
                    <p className="text-xs text-[#64716D]">All actions scheduled.</p>
                  ) : (
                    unscheduledItems.map((i) => (
                      <button
                        key={i.id}
                        onClick={() => setSelectedPileId(i.id)}
                        className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition ${
                          selectedPileId === i.id
                            ? "border-[#1F4D45] bg-[#EAF1EF] text-[#0B2436]"
                            : "border-[#E4E7E5] bg-white text-[#252825] hover:border-[#1F4D45]"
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

          {step === 9 && (
            <div className="space-y-4">
              <h2 className="font-serif text-xl font-semibold text-[#0B2436]">9. Full Week &amp; Launch (Mon–Sun)</h2>
              {renderWeekGrid(false)}
              <div className="flex justify-end">
                <Link
                  href="/actions"
                  onClick={() => window.localStorage.removeItem(STORAGE_KEY)}
                  className="rounded-xl bg-[#1F4D45] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#286459]"
                >
                  Set Week in Motion ✓
                </Link>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between border-t border-[#E4E7E5] pt-4">
            <button
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              disabled={step === 1}
              className="rounded-lg border border-[#E4E7E5] px-3.5 py-1.5 text-xs font-medium text-[#0B2436] disabled:opacity-30"
            >
              ← Back
            </button>
            <span className="text-xs text-[#64716D]">Step {step} of 9</span>
            <button
              onClick={() => setStep((s) => Math.min(9, s + 1))}
              disabled={step === 9}
              className="rounded-lg bg-[#1F4D45] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-30"
            >
              Next →
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
