"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { RichText } from "@/components/rich-text";
import { completeItem, db, mutate, useAreas, useGoals, useItems, useProjects } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { Milestones, WeeklyRhythm } from "@/components/goal-progress";
import { EditText } from "@/components/plan-ui";
import { RoleSelect } from "@/components/role-ui";
import { AddProjectAction } from "@/components/add-project-action";
import { CHUNK_MAX_CHARS, chunkProject, transcribeAudio } from "@/lib/integrations";
import type { Project } from "@/lib/types";
import { useAutosave } from "@/lib/use-autosave";
import { HELM_BUSY, HelmWorkingLabel } from "@/components/ui/helm-working";

type ChunkGroup = { title: string; items: string[] };
/** Key for one planned action: its chunk and place in it (titles can repeat across chunks). */
const slot = (chunk: number, item: number) => `${chunk}:${item}`;

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { areas } = useAreas();
  const { projects, loading } = useProjects();
  const { goals } = useGoals();
  const { items: allItems } = useItems({ open: false });

  const project = projects.find((x) => x.id === id);
  // Every project has exactly one goal (made with the project); it is what the Goal box edits.
  const goal = goals.find((g) => g.project_id === id);

  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("");
  // Which project the title/purpose fields were filled from; until then nothing is shown or saved.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [dumpText, setDumpText] = useState("");
  const [chunks, setChunks] = useState<ChunkGroup[]>([]);
  const [chunking, setChunking] = useState(false);
  const [chunkError, setChunkError] = useState<string | null>(null);
  const [dates, setDates] = useState<Record<string, string>>({});
  const [scheduling, setScheduling] = useState(false);
  const [recording, setRecording] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (!project) return;
    setTitle(project.title);
    setPurpose(project.purpose ?? "");
    setLoadedId(project.id);
  }, [project?.id]);

  const paceOwner = goal && {
    goalId: goal.id,
    noun: "project" as const,
    // The goal follows the project's dates; a project without a start date is paced from its creation.
    start: project?.start_date ?? goal.start_date,
    target: project?.finish_date ?? null,
    weeklyTarget: goal.weekly_target,
  };

  // Purpose and title save as you type, and when you leave the page; there is no Save button to forget.
  const purposeSave = useAutosave(purpose, project && loadedId === project.id ? (project.purpose ?? "") : undefined, async (v) => {
    if (await mutate(db().from("projects").update({ purpose: v }).eq("id", id))) {
      if (goal) await mutate(db().from("goals").update({ purpose: plainText(v) }).eq("id", goal.id));
    } else throw new Error("not saved");
  });
  const titleSave = useAutosave(title, project && loadedId === project.id ? project.title : undefined, async (v) => {
    if (!v.trim() || v.trim() === project?.title) return;
    if (!(await mutate(db().from("projects").update({ title: v.trim() }).eq("id", id)))) throw new Error("not saved");
  });

  const projectItems = useMemo(() => allItems.filter((i) => i.project_id === id), [allItems, id]);
  const doneCount = projectItems.filter((i) => i.done_at).length;
  const totalCount = projectItems.length;
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  const loadByDate = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of allItems) {
      if (!item.done_at && item.due_date) {
        map[item.due_date] = (map[item.due_date] ?? 0) + 1;
      }
    }
    return map;
  }, [allItems]);

  if (!project) {
    return loading ? null : (
      <p className="text-sm text-[var(--muted)]">
        Project not found.{" "}
        <Link href="/projects" className="underline">
          All projects
        </Link>
      </p>
    );
  }

  function saved() {
    setSavedMsg("Saved");
    setTimeout(() => setSavedMsg(null), 1600);
  }
  async function update(patch: Partial<Project>) {
    if (await mutate(db().from("projects").update(patch).eq("id", id))) saved();
  }
  async function updateGoal(patch: { goal?: string; purpose?: string | null; role_id?: string | null }) {
    if (goal && (await mutate(db().from("goals").update(patch).eq("id", goal.id)))) saved();
  }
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
        if (text.trim()) {
          setDumpText((prev) => (prev ? `${prev}\n${text.trim()}` : text.trim()));
        }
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
      // Send the dump as written (list or paragraph); Helm pulls the actions out and groups them.
      const res = await chunkProject(project!.title, text);
      if (!res.chunks?.length) throw new Error("Helm didn't find any actions in that. Add a bit more and try again.");
      setChunks(res.chunks);
      // Each chunk starts on its own day so related actions land together; every date stays editable.
      const t = today();
      const nextDates: Record<string, string> = {};
      res.chunks.forEach((c, ci) => c.items.forEach((_, j) => (nextDates[slot(ci, j)] = addDays(t, ci))));
      setDates(nextDates);
      setStep(2);
    } catch (e) {
      // Stay on the dump so nothing is lost; no silent fallback that lumps everything together.
      setChunkError(e instanceof Error ? e.message : "Helm couldn't chunk that. Try again.");
    } finally {
      setChunking(false);
    }
  }

  async function scheduleAll() {
    if (scheduling) return;
    const rows = chunks.flatMap((c, ci) =>
      c.items.map((itemTitle, j) => ({
        title: itemTitle,
        chunk: c.title,
        area_id: project!.area_id,
        project_id: project!.id,
        due_date: dates[slot(ci, j)] || today(),
      })),
    );
    if (!rows.length) return;
    setScheduling(true);
    try {
      await mutate(db().from("items").insert(rows));
      setDumpText("");
      setChunks([]);
      setStep(1);
      setSavedMsg("Scheduled");
      setTimeout(() => setSavedMsg(null), 2000);
    } finally {
      setScheduling(false);
    }
  }

  async function remove() {
    if (await mutate(db().from("projects").delete().eq("id", id))) router.push("/projects");
  }

  const flatScheduled = chunks.flatMap((c) => c.items);
  // Open project actions grouped by chunk; ones without a chunk go last under "Other".
  const actionGroups = (() => {
    const groups = new Map<string, typeof projectItems>();
    for (const item of projectItems) {
      const key = item.chunk ?? "";
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : 0));
  })();
  const tooLong = dumpText.trim().length > CHUNK_MAX_CHARS;

  return (
    <div className="mx-auto max-w-[880px] space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/projects" className="text-xs font-medium text-[var(--muted)] hover:text-[var(--navy)]">
          ← All Projects
        </Link>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {savedMsg && <span className="font-medium text-[var(--primary)]">✓ {savedMsg}</span>}
          <select
            value={project.area_id}
            onChange={(e) => update({ area_id: e.target.value })}
            className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-[var(--navy)] outline-none"
          >
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={project.start_date ?? ""}
            onChange={(e) => update({ start_date: e.target.value || null })}
            className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-[var(--navy)] outline-none"
          />
          <span className="text-[var(--muted)]">→</span>
          <input
            type="date"
            value={project.finish_date ?? ""}
            onChange={(e) => update({ finish_date: e.target.value || null })}
            className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-[var(--navy)] outline-none"
          />
          <select
            value={project.status}
            onChange={(e) => update({ status: e.target.value as Project["status"] })}
            className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 capitalize text-[var(--navy)] outline-none"
          >
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="done">Done</option>
          </select>
        </div>
      </div>

      {/* Project Title */}
      <input
        aria-label="Project title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => void titleSave.flush()}
        className="w-full bg-transparent text-[28px] font-semibold tracking-tight text-[var(--navy)] outline-none"
      />

      {/* 2-Column Multimodal Purpose & Goal Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--line)] bg-white p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Purpose</span>
            <span aria-live="polite" className="text-[11px] text-[var(--muted)]">
              {purposeSave.state === "saving" ? "Saving…" : purposeSave.state === "saved" ? "✓ Saved" : "Saves as you type"}
            </span>
          </div>
          {loadedId === project.id && <RichText
            key={`${project.id}-purpose`}
            value={purpose}
            onChange={setPurpose}
            label="Purpose"
            placeholder="Why does this project matter?"
          />}
        </div>

        <section aria-labelledby="project-goal" className="rounded-xl border border-[var(--line)] bg-white p-4">
          <h2 id="project-goal" className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Goal</h2>
          {goal && (
            <EditText
              key={goal.id}
              value={goal.goal}
              onSave={(v) => v.trim() && v.trim() !== goal.goal && void updateGoal({ goal: v.trim() })}
              label="Project goal"
              placeholder="What is the finite outcome?"
              wrap
              className="w-full bg-transparent text-[15px] font-medium leading-6 text-[var(--navy)] outline-none"
            />
          )}
          {goal && (
            <RoleSelect areaId={project.area_id} value={goal.role_id} onChange={(role_id) => void updateGoal({ role_id })}
              className="mt-2 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-xs text-[var(--navy)] outline-none" />
          )}
          <p className="mt-2 text-xs text-[var(--muted)]">Tasks in this project count toward this goal{goal?.role_id ? " and start with its role" : ""}.</p>
        </section>
      </div>

      {/* Goal Progress card */}
      <div className="rounded-xl border border-[var(--line)] bg-white p-5">
        <div className="mb-2.5 flex items-center justify-between text-sm">
          <span className="font-semibold text-[var(--navy)]">Goal Progress</span>
          <span className="font-semibold text-[var(--primary)]">
            {doneCount} of {totalCount} actions done ({pct}%)
          </span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--primary-soft)]">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${pct}%`,
              background: "var(--primary)",
            }}
          />
        </div>
      </div>

      <div className="space-y-6 rounded-xl border border-[var(--line)] bg-white p-5">
        {paceOwner && <Milestones owner={paceOwner} />}
        {paceOwner && <WeeklyRhythm owner={paceOwner} />}
      </div>

      {/* Deliberate 3-Step Planning Stepper */}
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

        <div className="p-5">
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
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
                placeholder="Type or speak it in. A list or a ramble both work; Helm pulls out the actions."
                className="w-full resize-none rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 text-sm leading-relaxed text-[var(--text)] outline-none focus:border-[var(--primary)] focus:bg-white"
              />
              {chunkError && (
                <p role="alert" className="rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]">
                  {chunkError}
                </p>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className={`text-xs ${tooLong ? "text-[var(--danger)]" : "text-[var(--muted)]"}`}>
                  {tooLong
                    ? `Too long for one pass (${dumpText.trim().length.toLocaleString()} / ${CHUNK_MAX_CHARS.toLocaleString()} characters). Split it up.`
                    : "Nothing is scheduled yet."}
                </span>
                <button
                  type="button"
                  onClick={runChunking}
                  disabled={chunking || !dumpText.trim() || tooLong}
                  className={`rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--primary-hover)] disabled:opacity-40 ${chunking ? HELM_BUSY : ""}`}
                >
                  {chunking ? <HelmWorkingLabel label="Chunking…" /> : "Next: Chunk with Helm →"}
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-[var(--navy)]">2. Chunk Related Actions</h2>
              {chunks.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">Add items in Step 1 first.</p>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {chunks.map((c, idx) => (
                    <div key={idx} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
                      <div className="mb-2 text-xs font-semibold text-[var(--navy)]">{c.title}</div>
                      <ul className="space-y-1.5">
                        {c.items.map((item, j) => (
                          <li key={j} className="rounded-lg bg-white px-3 py-2 text-sm text-[var(--text)]">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-between pt-2">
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
                  disabled={chunks.length === 0}
                  className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-white disabled:opacity-40"
                >
                  Next: Review &amp; Schedule →
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-[var(--navy)]">3. Review &amp; Schedule</h2>
              <div className="space-y-3">
                {chunks.map((c, ci) => (
                  <section key={ci} aria-label={c.title} className="rounded-xl border border-[var(--line)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2.5">
                      <div>
                        <h3 className="text-xs font-semibold text-[var(--navy)]">{c.title}</h3>
                        {(() => {
                          const already = loadByDate[dates[slot(ci, 0)] || today()] ?? 0;
                          return already > 0 ? (
                            <p className="text-[11px] text-[var(--muted)]">
                              You already have {already} other {already === 1 ? "task" : "tasks"} that day
                            </p>
                          ) : null;
                        })()}
                      </div>
                      <label className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
                        Whole chunk
                        <input
                          type="date"
                          aria-label={`Date for all of ${c.title}`}
                          value={dates[slot(ci, 0)] || today()}
                          onChange={(e) => {
                            const v = e.target.value;
                            setDates((prev) => {
                              const next = { ...prev };
                              c.items.forEach((_, j) => (next[slot(ci, j)] = v));
                              return next;
                            });
                          }}
                          className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1 text-xs text-[var(--navy)] outline-none"
                        />
                      </label>
                    </div>
                    <div className="divide-y divide-[var(--line)]">
                      {c.items.map((item, j) => {
                        const chosenDate = dates[slot(ci, j)] || today();
                        return (
                          <div key={j} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                            <span className="text-sm font-medium text-[var(--navy)]">{item}</span>
                            <input
                              type="date"
                              aria-label={`Date for ${item}`}
                              value={chosenDate}
                              onChange={(e) => setDates((prev) => ({ ...prev, [slot(ci, j)]: e.target.value }))}
                              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--navy)] outline-none"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
              <div className="flex items-center justify-between pt-2">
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
                  disabled={scheduling || flatScheduled.length === 0}
                  className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--primary-hover)] disabled:opacity-40"
                >
                  {scheduling ? "Scheduling…" : "Schedule actions"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active & Completed Project Actions */}
      <section className="rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-[var(--navy)]">Project Actions ({totalCount})</h2>
        {projectItems.length === 0 ? (
          <p className="text-xs text-[var(--muted)]">No actions yet. Add one below, or use the Brain Dump above for a batch.</p>
        ) : (
          <div className="space-y-4">
            {actionGroups.map(([chunk, groupItems]) => (
              <div key={chunk || "other"}>
                {(chunk || actionGroups.length > 1) && (
                  <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">{chunk || "Other"}</h3>
                )}
                <div className="divide-y divide-[var(--line)]">
                  {groupItems.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={!!item.done_at}
                        onChange={() => !item.done_at && completeItem(item.id)}
                        aria-label={`Mark ${item.title} complete`}
                        className="size-4 cursor-pointer accent-[var(--primary)]"
                      />
                      <span className={`flex-1 text-sm ${item.done_at ? "text-[var(--muted)] line-through" : "text-[var(--text)]"}`}>
                        {item.title}
                      </span>
                      {item.due_date && (
                        <span className="rounded-md bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] text-[var(--muted)]">{item.due_date}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <AddProjectAction project={project} />
      </section>

      <div className="border-t border-[var(--line)] pt-4 text-xs">
        {!deleting ? (
          <button onClick={() => setDeleting(true)} className="text-[var(--muted)] hover:text-[var(--danger)]">
            Delete project…
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button onClick={remove} className="rounded-lg bg-[var(--danger)] px-3 py-1.5 font-medium text-white">
              Confirm Delete
            </button>
            <button onClick={() => setDeleting(false)} className="rounded-lg border border-[var(--line)] px-3 py-1.5">
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function plainText(html: string) {
  const text = new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";
  return text.replace(/\s+/g, " ").trim() || null;
}
