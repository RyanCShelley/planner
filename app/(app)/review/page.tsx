"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { db, mutate, useAreas, useBlocks, useItems, useProjects } from "@/lib/data";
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
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = ["6 AM", "7 AM", "8 AM", "9 AM", "10 AM", "11 AM", "12 PM", "1 PM", "2 PM", "3 PM", "4 PM", "5 PM"];

export default function ReviewPage() {
  const [step, setStep] = useState(1);
  const [looseText, setLooseText] = useState("");
  const [aiScan, setAiScan] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [pastEvents, setPastEvents] = useState<CalendarEvent[]>([]);
  const [nextEvents, setNextEvents] = useState<CalendarEvent[]>([]);

  const t = today();
  const thisMon = mondayOfWeek(t);
  const nextMon = addDays(thisMon, 7);
  const nextSun = addDays(nextMon, 6);

  const { areas } = useAreas();
  const { items } = useItems();
  const { projects } = useProjects();
  const { blocks } = useBlocks(nextMon, nextSun);

  useEffect(() => {
    fetchCalendarEvents(addDays(t, -7), t).then((r) => setPastEvents(r.events)).catch(() => {});
    fetchCalendarEvents(nextMon, nextSun).then((r) => setNextEvents(r.events)).catch(() => {});
  }, [t, nextMon, nextSun]);

  const inboxItems = useMemo(() => items.filter((i) => !i.area_id), [items]);
  const unscheduledItems = useMemo(() => items.filter((i) => !i.due_date && i.area_id), [items]);
  const activeProjects = useMemo(() => projects.filter((p) => p.status !== "done"), [projects]);

  async function addLoose() {
    const title = looseText.trim();
    if (!title) return;
    setLooseText("");
    await mutate(db().from("items").insert({ title }));
  }

  async function scanNotes() {
    setScanning(true);
    try {
      const ans = await askHelm("Review my open items and notes: are there any follow-up actions or commitments I might have missed? List them concisely.");
      setAiScan(ans);
    } catch {
      setAiScan("Configure AI_GATEWAY_API_KEY or ANTHROPIC_API_KEY in Vercel to enable AI note scanning.");
    } finally {
      setScanning(false);
    }
  }

  function renderWeekGrid() {
    const weekDates = Array.from({ length: 7 }, (_, i) => addDays(nextMon, i));
    return (
      <div className="overflow-x-auto rounded-xl border border-line bg-white">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-[54px_repeat(7,1fr)] border-b border-line bg-surface text-center text-xs font-semibold text-heading">
            <div className="p-2 text-muted">Time</div>
            {weekDates.map((d, i) => (
              <div key={d} className="border-l border-line p-2">
                {DAY_LABELS[i]} {d.slice(8)}
              </div>
            ))}
          </div>
          {HOURS.map((hr, hIdx) => {
            const hour24 = hIdx + 6;
            return (
              <div key={hr} className="grid min-h-10 grid-cols-[54px_repeat(7,1fr)] border-b border-line/60">
                <div className="pr-2 pt-1 text-right text-[11px] text-muted">{hr}</div>
                {weekDates.map((d) => {
                  const dayEvents = nextEvents.filter((e) => e.start?.startsWith(d) && !e.all_day && new Date(e.start).getHours() === hour24);
                  const dayBlocks = blocks.filter((b) => b.date === d && b.start_time && parseInt(b.start_time.slice(0, 2), 10) === hour24);
                  return (
                    <div key={d} className="space-y-1 border-l border-line/60 p-1">
                      {dayEvents.map((e) => (
                        <div key={e.id} className="truncate rounded border-l-2 border-[#B69B6C] bg-[#F8F4EC] px-1.5 py-0.5 text-[11px] font-medium text-heading">
                          {e.title}
                        </div>
                      ))}
                      {dayBlocks.map((b) => (
                        <div key={b.id} className="truncate rounded border-l-2 border-[#1F4D45] bg-[#EAF1EF] px-1.5 py-0.5 text-[11px] font-medium text-[#1F4D45]">
                          {b.title}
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
    <div className="space-y-6">
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-heading">Weekly Review</h1>

      <div className="grid gap-6 lg:grid-cols-[230px_1fr]">
        <nav className="flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
          {STEPS.map((label, idx) => {
            const n = idx + 1;
            const active = step === n;
            const done = step > n;
            return (
              <button
                key={label}
                onClick={() => setStep(n)}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                  active
                    ? "border-button bg-white font-semibold text-heading shadow-xs"
                    : "border-transparent bg-surface text-muted hover:text-heading"
                }`}
              >
                <span
                  className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                    active ? "bg-button text-white" : done ? "bg-[#B69B6C] text-white" : "bg-line text-text"
                  }`}
                >
                  {n}
                </span>
                {label}
              </button>
            );
          })}
        </nav>

        <section className="rounded-xl border border-line bg-white p-6">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="font-serif text-xl font-semibold text-heading">1. Life Plan, Resolutions &amp; Think &amp; Grow Rich</h2>
              <div className="rounded-lg border-l-4 border-[#B69B6C] bg-surface p-4 text-sm leading-relaxed text-heading">
                Review your Resolutions, your Think &amp; Grow Rich financial focus, and your progress across {areas.length} areas before looking at tasks.
              </div>
              <Link href="/areas" className="inline-flex rounded-lg border border-line px-3.5 py-2 text-xs font-medium text-heading hover:bg-surface">
                Open Life Plan &amp; Areas →
              </Link>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="font-serif text-xl font-semibold text-heading">2. Gather Loose Ends</h2>
              <div className="flex gap-2">
                <input
                  value={looseText}
                  onChange={(e) => setLooseText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addLoose()}
                  placeholder="Add loose paper, thought, or leftover item..."
                  className="flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-button"
                />
                <button onClick={addLoose} className="rounded-lg bg-button px-4 py-2 text-sm font-medium text-white">
                  Add
                </button>
              </div>
              <div className="space-y-2">
                {inboxItems.map((i) => (
                  <div key={i.id} className="rounded-lg border border-line px-3.5 py-2.5 text-sm">{i.title}</div>
                ))}
                {inboxItems.length === 0 && <p className="text-sm text-muted">Inbox is clear.</p>}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="font-serif text-xl font-semibold text-heading">3. Process Notes</h2>
              <button
                onClick={scanNotes}
                disabled={scanning}
                className="rounded-lg border border-[#B69B6C] bg-[#F8F4EC] px-4 py-2 text-xs font-medium text-heading hover:opacity-90 disabled:opacity-50"
              >
                {scanning ? "Scanning with Helm…" : "✦ Ask Helm for Missed Actions"}
              </button>
              {aiScan && <div className="whitespace-pre-wrap rounded-lg border border-line bg-surface p-4 text-sm">{aiScan}</div>}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <h2 className="font-serif text-xl font-semibold text-heading">4. Past Week’s Meetings</h2>
              {pastEvents.length === 0 ? (
                <p className="text-sm text-muted">No past Google Calendar meetings loaded. Connect Google Calendar via Sync &amp; Alerts in the header.</p>
              ) : (
                pastEvents.map((e) => (
                  <div key={e.id} className="flex items-center justify-between rounded-lg border border-line px-3.5 py-2.5 text-sm">
                    <span>{e.title}</span>
                    <button
                      onClick={() => mutate(db().from("items").insert({ title: `Follow up: ${e.title}` }))}
                      className="rounded-md border border-line px-2.5 py-1 text-xs hover:bg-surface"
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
              <h2 className="font-serif text-xl font-semibold text-heading">5. Upcoming Meetings</h2>
              {nextEvents.length === 0 ? (
                <p className="text-sm text-muted">No upcoming Google Calendar meetings loaded.</p>
              ) : (
                nextEvents.map((e) => (
                  <div key={e.id} className="flex items-center justify-between rounded-lg border border-line px-3.5 py-2.5 text-sm">
                    <span>{e.title}</span>
                    <button
                      onClick={() => mutate(db().from("items").insert({ title: `Prep: ${e.title}` }))}
                      className="rounded-md bg-button px-2.5 py-1 text-xs text-white"
                    >
                      + Add Prep
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {step === 6 && (
            <div className="space-y-3">
              <h2 className="font-serif text-xl font-semibold text-heading">6. Review Projects</h2>
              {activeProjects.map((p) => (
                <Link key={p.id} href={`/projects/${p.id}`} className="flex items-center justify-between rounded-lg border border-line px-4 py-3 text-sm hover:bg-surface">
                  <span className="font-medium text-heading">{p.title}</span>
                  <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs text-muted">{p.status}</span>
                </Link>
              ))}
              {activeProjects.length === 0 && <p className="text-sm text-muted">No active projects.</p>}
            </div>
          )}

          {step === 7 && (
            <div className="space-y-3">
              <h2 className="font-serif text-xl font-semibold text-heading">7. Someday / Maybe</h2>
              {unscheduledItems.map((i) => (
                <div key={i.id} className="flex items-center justify-between rounded-lg border border-line px-3.5 py-2.5 text-sm">
                  <span>{i.title}</span>
                  <button
                    onClick={() => mutate(db().from("items").update({ due_date: nextMon }).eq("id", i.id))}
                    className="rounded-md bg-button px-2.5 py-1 text-xs text-white"
                  >
                    Move to This Week
                  </button>
                </div>
              ))}
              {unscheduledItems.length === 0 && <p className="text-sm text-muted">No parked items.</p>}
            </div>
          )}

          {step === 8 && (
            <div className="space-y-4">
              <h2 className="font-serif text-xl font-semibold text-heading">8. Chunk &amp; Place on Calendar (Mon–Sun)</h2>
              {renderWeekGrid()}
            </div>
          )}

          {step === 9 && (
            <div className="space-y-4">
              <h2 className="font-serif text-xl font-semibold text-heading">9. Review Full Week &amp; Set in Motion (Mon–Sun)</h2>
              {renderWeekGrid()}
              <div className="pt-2">
                <Link href="/actions" className="inline-flex rounded-lg bg-button px-4 py-2 text-sm font-medium text-white">
                  Set Week in Motion ✓
                </Link>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between border-t border-line pt-4">
            <button
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              disabled={step === 1}
              className="rounded-lg border border-line px-3.5 py-1.5 text-xs font-medium text-text disabled:opacity-40"
            >
              ← Back
            </button>
            {step < 9 && (
              <button
                onClick={() => setStep((s) => Math.min(9, s + 1))}
                className="rounded-lg bg-button px-4 py-1.5 text-xs font-medium text-white"
              >
                Next: {STEPS[step]} →
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
