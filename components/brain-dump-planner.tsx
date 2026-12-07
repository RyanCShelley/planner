"use client";

// The project page's 3-step planner: Brain Dump -> Chunk Actions -> Review & Schedule.
// Helm expands rough points into concrete actions, defines each one, and groups them; Ryan edits before anything is saved.
import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { db, mutate } from "@/lib/data";
import { fmtLen } from "@/lib/blocks";
import { CHUNK_MAX_CHARS, chunkProject, transcribeAudio, type ChunkAction } from "@/lib/integrations";
import { HELM_BUSY, HelmWorkingLabel } from "@/components/ui/helm-working";

type PlanAction = ChunkAction & { key: string; keep: boolean };
type PlanChunk = { key: string; title: string; why: string; items: PlanAction[] };

const EST = [15, 30, 45, 60, 90];
let seq = 0;
const nextKey = () => `a${++seq}`;

export function BrainDumpPlanner({
  project,
  loadByDate,
  onScheduled,
}: {
  project: { id: string; title: string; area_id: string };
  loadByDate: Record<string, number>;
  onScheduled: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [dumpText, setDumpText] = useState("");
  const [chunks, setChunks] = useState<PlanChunk[]>([]);
  const [chunking, setChunking] = useState(false);
  const [chunkError, setChunkError] = useState<string | null>(null);
  const [dates, setDates] = useState<Record<string, string>>({});
  const [scheduling, setScheduling] = useState(false);
  const [recording, setRecording] = useState(false);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  async function toggleSpeakDump() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (ev) => ev.data.size > 0 && audioChunksRef.current.push(ev.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (!blob.size) return;
        const text = await transcribeAudio(blob).catch(() => "");
        if (text.trim()) setDumpText((prev) => (prev ? `${prev}\n${text.trim()}` : text.trim()));
      };
      recorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  }

  async function runChunking() {
    const text = dumpText.trim();
    if (!text || text.length > CHUNK_MAX_CHARS) return;
    setChunking(true);
    setChunkError(null);
    try {
      // Send the dump as written (list or paragraph); Helm expands the points into actions and groups them.
      const res = await chunkProject(project.title, text);
      if (!res.chunks?.length) throw new Error("Helm didn't find any actions in that. Add a bit more and try again.");
      const next: PlanChunk[] = res.chunks.map((c) => ({
        key: nextKey(),
        title: c.title,
        why: c.why ?? "",
        items: c.items.map((i) => ({ ...i, key: nextKey(), keep: true })),
      }));
      setChunks(next);
      // No dates yet: actions stay on the project (off Today, the calendar and the Inbox) until Ryan dates them.
      setDates({});
      setStep(2);
    } catch (e) {
      // Stay on the dump so nothing is lost; no silent fallback that lumps everything together.
      setChunkError(e instanceof Error ? e.message : "Helm couldn't chunk that. Try again.");
    } finally {
      setChunking(false);
    }
  }

  const editChunk = (ck: string, patch: Partial<PlanChunk>) =>
    setChunks((prev) => prev.map((c) => (c.key === ck ? { ...c, ...patch } : c)));
  const editAction = (ck: string, ak: string, patch: Partial<PlanAction>) =>
    setChunks((prev) =>
      prev.map((c) => (c.key === ck ? { ...c, items: c.items.map((i) => (i.key === ak ? { ...i, ...patch } : i)) } : c)),
    );
  const removeAction = (ck: string, ak: string) =>
    setChunks((prev) => prev.map((c) => (c.key === ck ? { ...c, items: c.items.filter((i) => i.key !== ak) } : c)));
  const addAction = (ck: string) => {
    const key = nextKey();
    const first = chunks.find((c) => c.key === ck)?.items[0]?.key;
    setDates((d) => ({ ...d, [key]: (first && d[first]) || "" }));
    setChunks((prev) =>
      prev.map((c) =>
        c.key === ck
          ? { ...c, items: [...c.items, { key, title: "", detail: "", from: "", added: false, est_min: null, keep: true }] }
          : c,
      ),
    );
    setFocusKey(key); // the new, empty title takes focus when it renders
  };

  // What gets scheduled: kept actions with a title, in chunks that still have one.
  const planned = chunks
    .map((c) => ({ ...c, items: c.items.filter((i) => i.keep && i.title.trim()) }))
    .filter((c) => c.items.length);
  const plannedCount = planned.reduce((n, c) => n + c.items.length, 0);
  const keptCount = chunks.reduce((n, c) => n + c.items.filter((i) => i.keep).length, 0);
  const addedCount = chunks.reduce((n, c) => n + c.items.filter((i) => i.keep && i.added).length, 0);
  const datedCount = planned.reduce((n, c) => n + c.items.filter((i) => dates[i.key]).length, 0);
  const plannedMin = planned.reduce((n, c) => n + c.items.reduce((m, i) => m + (i.est_min ?? 0), 0), 0);

  async function scheduleAll() {
    if (scheduling) return;
    const rows = planned.flatMap((c) =>
      c.items.map((i) => ({
        title: i.title.trim(),
        notes: i.detail.trim() || null,
        est_min: i.est_min,
        chunk: c.title.trim() || "Actions",
        area_id: project.area_id,
        project_id: project.id,
        due_date: dates[i.key] || null,
      })),
    );
    if (!rows.length) return;
    setScheduling(true);
    try {
      if (await mutate(db().from("items").insert(rows))) {
        setDumpText("");
        setChunks([]);
        setStep(1);
        onScheduled();
      }
    } finally {
      setScheduling(false);
    }
  }

  const tooLong = dumpText.trim().length > CHUNK_MAX_CHARS;
  const tag = "rounded-full px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide";

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
      <div className="grid grid-cols-3 border-b border-[var(--line)] bg-[var(--surface)] p-2">
        {(
          [
            [1, "Brain Dump", "Dump"],
            [2, "Chunk Actions", "Chunk"],
            [3, "Review & Schedule", "Schedule"],
          ] as const
        ).map(([n, label, short]) => {
          const active = step === n;
          const completed = step > n;
          return (
            <button
              key={n}
              type="button"
              onClick={() => setStep(n)}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-1 py-2 text-xs font-semibold transition sm:gap-2 ${
                active ? "bg-white text-[var(--navy)] shadow-xs" : "text-[var(--muted)] hover:text-[var(--navy)]"
              }`}
            >
              <span
                className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] text-white ${
                  active ? "bg-[var(--primary)]" : completed ? "bg-[var(--sun-strong)]" : "bg-[var(--line-strong)] text-[var(--navy)]"
                }`}
              >
                {n}
              </span>
              <span className="sm:hidden">{short}</span>
              <span className="hidden sm:inline">{label}</span>
            </button>
          );
        })}
      </div>

      <div className="p-4 sm:p-5">
        {step === 1 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--navy)]">1. Brain Dump</h2>
              <button
                type="button"
                onClick={toggleSpeakDump}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  recording
                    ? "border-[var(--danger)] bg-[var(--danger-bg)] text-[var(--danger)]"
                    : "border-[var(--line)] bg-[var(--surface)] text-[var(--navy)] hover:bg-[var(--primary-soft)]"
                }`}
              >
                {recording ? "● Stop Speaking" : "🎤 Speak Actions"}
              </button>
            </div>
            <textarea
              value={dumpText}
              onChange={(e) => setDumpText(e.target.value)}
              rows={5}
              placeholder="Type or speak it in. Rough points are fine; Helm turns each one into real next actions."
              className="w-full resize-none rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 text-sm leading-relaxed text-[var(--text)] outline-none focus:border-[var(--primary)] focus:bg-white"
            />
            {chunkError && (
              <p role="alert" className="rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]">
                {chunkError}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className={`text-xs ${tooLong ? "text-[var(--danger)]" : "text-[var(--muted)]"}`}>
                {tooLong
                  ? `Too long for one pass (${dumpText.trim().length.toLocaleString()} / ${CHUNK_MAX_CHARS.toLocaleString()} characters). Split it up.`
                  : "Nothing is scheduled yet. You review every action first."}
              </span>
              <button
                type="button"
                onClick={runChunking}
                disabled={chunking || !dumpText.trim() || tooLong}
                className={`rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--primary-hover)] disabled:opacity-40 ${chunking ? HELM_BUSY : ""}`}
              >
                {chunking ? <HelmWorkingLabel label="Turning points into actions…" /> : "Next: Chunk with Helm →"}
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--navy)]">2. Chunk Related Actions</h2>
              {chunks.length > 0 && (
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {keptCount} {keptCount === 1 ? "action" : "actions"}{addedCount ? `, ${addedCount} worked out by Helm` : ""}. Edit anything; untick what you don&apos;t want.
                </p>
              )}
            </div>
            {chunks.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">Add items in Step 1 first.</p>
            ) : (
              <div className="space-y-3">
                {chunks.map((c) => (
                  <section key={c.key} aria-label={c.title || "Chunk"} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 sm:p-4">
                    <input
                      aria-label="Chunk name"
                      value={c.title}
                      onChange={(e) => editChunk(c.key, { title: e.target.value })}
                      className="w-full bg-transparent text-sm font-semibold text-[var(--navy)] outline-none"
                    />
                    {c.why && <p className="mb-2 text-xs text-[var(--muted)]">{c.why}</p>}
                    <ul className="space-y-1.5">
                      {c.items.map((i) => (
                        <li
                          key={i.key}
                          data-testid="plan-action"
                          className={`rounded-lg border border-transparent bg-white px-2.5 py-2 transition focus-within:border-[var(--line)] ${i.keep ? "" : "opacity-50"}`}
                        >
                          <div className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              checked={i.keep}
                              onChange={(e) => editAction(c.key, i.key, { keep: e.target.checked })}
                              aria-label={`Keep ${i.title || "action"}`}
                              className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
                            />
                            <div className="min-w-0 flex-1">
                              <textarea
                                autoFocus={i.key === focusKey}
                                aria-label="Action"
                                value={i.title}
                                placeholder="New action"
                                rows={1}
                                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                                onChange={(e) => editAction(c.key, i.key, { title: e.target.value.replace(/\n/g, " ") })}
                                className="field-sizing-content w-full resize-none bg-transparent text-sm font-medium leading-snug text-[var(--navy)] outline-none"
                              />
                              <textarea
                                aria-label={`What ${i.title || "this action"} means`}
                                value={i.detail}
                                placeholder="What exactly to do, and what done looks like"
                                rows={1}
                                onChange={(e) => editAction(c.key, i.key, { detail: e.target.value })}
                                className="field-sizing-content w-full resize-none bg-transparent text-xs leading-relaxed text-[var(--muted)] outline-none"
                              />
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted)]">
                                {i.added && <span className={`${tag} bg-[var(--primary-soft)] text-[var(--primary)]`}>Helm added</span>}
                                {i.from && <span className="min-w-0 truncate italic">from “{i.from}”</span>}
                              </div>
                            </div>
                            <select
                              aria-label={`Time for ${i.title || "action"}`}
                              value={i.est_min ?? ""}
                              onChange={(e) => editAction(c.key, i.key, { est_min: e.target.value ? Number(e.target.value) : null })}
                              className="shrink-0 appearance-none rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--navy)] outline-none"
                            >
                              <option value="">–</option>
                              {[...new Set([...EST, ...(i.est_min ? [i.est_min] : [])])].sort((a, b) => a - b).map((m) => (
                                <option key={m} value={m}>
                                  {fmtLen(m)}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => removeAction(c.key, i.key)}
                              aria-label={`Remove ${i.title || "action"}`}
                              className="shrink-0 rounded p-0.5 text-[var(--muted)] hover:text-[var(--danger)]"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => addAction(c.key)}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline"
                    >
                      <Plus className="size-3.5" /> Add action
                    </button>
                  </section>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-lg border border-[var(--line)] px-3.5 py-2 text-xs font-medium text-[var(--text)]"
              >
                ← Back to Dump
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                disabled={plannedCount === 0}
                className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-white disabled:opacity-40"
              >
                Next: Review &amp; Schedule →
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--navy)]">3. Review &amp; Schedule</h2>
              {plannedCount > 0 && (
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {plannedCount} {plannedCount === 1 ? "action" : "actions"}
                  {plannedMin ? `, about ${fmtLen(plannedMin)} in all` : ""}. Each definition is saved to the task&apos;s notes.
                  {" "}Actions without a date stay on this project, off Today, your calendar and the Inbox. Date them here or later.
                </p>
              )}
            </div>
            <div className="space-y-3">
              {planned.map((c) => {
                const first = dates[c.items[0].key] || "";
                const already = first ? (loadByDate[first] ?? 0) : 0;
                return (
                  <section key={c.key} aria-label={c.title} className="rounded-xl border border-[var(--line)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2.5">
                      <div>
                        <h3 className="text-xs font-semibold text-[var(--navy)]">{c.title}</h3>
                        {already > 0 && (
                          <p className="text-[11px] text-[var(--muted)]">
                            You already have {already} other {already === 1 ? "task" : "tasks"} that day
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                      <label className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
                        Whole chunk
                        <input
                          type="date"
                          aria-label={`Date for all of ${c.title}`}
                          value={first}
                          onChange={(e) => {
                            const v = e.target.value;
                            setDates((prev) => {
                              const next = { ...prev };
                              c.items.forEach((i) => (next[i.key] = v));
                              return next;
                            });
                          }}
                          className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1 text-xs text-[var(--navy)] outline-none"
                        />
                      </label>
                      {c.items.some((i) => dates[i.key]) && (
                        <button
                          type="button"
                          aria-label={`Remove the dates in ${c.title}`}
                          onClick={() =>
                            setDates((prev) => {
                              const next = { ...prev };
                              c.items.forEach((i) => (next[i.key] = ""));
                              return next;
                            })
                          }
                          className="rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--navy)]"
                        >
                          No date
                        </button>
                      )}
                      </div>
                    </div>
                    <div className="divide-y divide-[var(--line)]">
                      {c.items.map((i) => (
                        <div key={i.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                          <div className="min-w-0 flex-1">
                            <span className="text-sm font-medium text-[var(--navy)]">{i.title}</span>
                            {i.est_min ? <span className="ml-2 text-[11px] text-[var(--muted)]">{fmtLen(i.est_min)}</span> : null}
                            {i.detail && <p className="text-xs leading-relaxed text-[var(--muted)]">{i.detail}</p>}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {!dates[i.key] && <span className="text-[11px] text-[var(--muted)]">No date</span>}
                            <input
                              type="date"
                              aria-label={`Date for ${i.title}`}
                              value={dates[i.key] || ""}
                              onChange={(e) => setDates((prev) => ({ ...prev, [i.key]: e.target.value }))}
                              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--navy)] outline-none"
                            />
                            {dates[i.key] && (
                              <button
                                type="button"
                                aria-label={`Remove the date from ${i.title}`}
                                onClick={() => setDates((prev) => ({ ...prev, [i.key]: "" }))}
                                className="grid size-6 place-items-center rounded-md text-[var(--muted)] hover:text-[var(--navy)]"
                              >
                                <X className="size-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-lg border border-[var(--line)] px-3.5 py-2 text-xs font-medium text-[var(--text)]"
              >
                ← Back to Chunks
              </button>
              <button
                type="button"
                onClick={scheduleAll}
                disabled={scheduling || plannedCount === 0}
                className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--primary-hover)] disabled:opacity-40"
              >
                {scheduling ? "Saving…" : datedCount ? `Save actions (${datedCount} dated)` : "Save actions"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
