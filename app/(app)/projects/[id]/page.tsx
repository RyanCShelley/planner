"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { RichText } from "@/components/rich-text";
import { completeItem, db, mutate, useAreas, useItems, useProjects } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { chunkProject, transcribeAudio } from "@/lib/integrations";
import type { Project } from "@/lib/types";

type ChunkGroup = { title: string; items: string[] };

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { areas } = useAreas();
  const { projects, loading } = useProjects();
  const { items: allItems } = useItems({ open: false });

  const project = projects.find((x) => x.id === id);

  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("");
  const [goal, setGoal] = useState("");
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [dumpText, setDumpText] = useState("");
  const [chunks, setChunks] = useState<ChunkGroup[]>([]);
  const [chunking, setChunking] = useState(false);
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
    setGoal(project.goal ?? "");
  }, [project?.id]);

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
      <p className="text-sm text-[#64716D]">
        Project not found.{" "}
        <Link href="/projects" className="underline">
          All projects
        </Link>
      </p>
    );
  }

  async function update(patch: Partial<Project>) {
    await mutate(db().from("projects").update(patch).eq("id", id));
    setSavedMsg("Saved");
    setTimeout(() => setSavedMsg(null), 1600);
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
    const lines = dumpText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return;
    setChunking(true);
    try {
      const res = await chunkProject(project!.title, lines);
      const resultChunks =
        res.chunks?.length > 0
          ? res.chunks
          : [{ title: "Phase 1 · Core Actions", items: lines }];
      setChunks(resultChunks);
      const t = today();
      const nextDates: Record<string, string> = {};
      let idx = 0;
      for (const c of resultChunks) {
        for (const item of c.items) {
          nextDates[item] = addDays(t, Math.floor(idx / 2));
          idx++;
        }
      }
      setDates(nextDates);
      setStep(2);
    } catch {
      const half = Math.ceil(lines.length / 2);
      const fallback: ChunkGroup[] =
        lines.length > 2
          ? [
              { title: "Chunk 1 · Foundations", items: lines.slice(0, half) },
              { title: "Chunk 2 · Execution", items: lines.slice(half) },
            ]
          : [{ title: "Chunk 1 · Actions", items: lines }];
      setChunks(fallback);
      const t = today();
      const nextDates: Record<string, string> = {};
      lines.forEach((l, i) => {
        nextDates[l] = addDays(t, Math.floor(i / 2));
      });
      setDates(nextDates);
      setStep(2);
    } finally {
      setChunking(false);
    }
  }

  async function scheduleAll() {
    if (scheduling) return;
    const flat = chunks.flatMap((c) => c.items);
    if (!flat.length) return;
    setScheduling(true);
    try {
      await mutate(
        db()
          .from("items")
          .insert(
            flat.map((itemTitle) => ({
              title: itemTitle,
              area_id: project!.area_id,
              project_id: project!.id,
              due_date: dates[itemTitle] || today(),
            })),
          ),
      );
      setDumpText("");
      setChunks([]);
      setStep(1);
      setSavedMsg("Scheduled to Today");
      setTimeout(() => setSavedMsg(null), 2000);
    } finally {
      setScheduling(false);
    }
  }

  async function remove() {
    if (await mutate(db().from("projects").delete().eq("id", id))) router.push("/projects");
  }

  const flatScheduled = chunks.flatMap((c) => c.items);

  return (
    <div className="mx-auto max-w-[880px] space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/projects" className="text-xs font-medium text-[#64716D] hover:text-[#0B2436]">
          ← All Projects
        </Link>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {savedMsg && <span className="font-medium text-[#1F4D45]">✓ {savedMsg}</span>}
          <select
            value={project.area_id}
            onChange={(e) => update({ area_id: e.target.value })}
            className="rounded-lg border border-[#E4E7E5] bg-white px-2.5 py-1.5 text-[#0B2436] outline-none"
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
            className="rounded-lg border border-[#E4E7E5] bg-white px-2.5 py-1.5 text-[#0B2436] outline-none"
          />
          <span className="text-[#64716D]">→</span>
          <input
            type="date"
            value={project.finish_date ?? ""}
            onChange={(e) => update({ finish_date: e.target.value || null })}
            className="rounded-lg border border-[#E4E7E5] bg-white px-2.5 py-1.5 text-[#0B2436] outline-none"
          />
          <select
            value={project.status}
            onChange={(e) => update({ status: e.target.value as Project["status"] })}
            className="rounded-lg border border-[#E4E7E5] bg-white px-2.5 py-1.5 capitalize text-[#0B2436] outline-none"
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
        onBlur={() => title.trim() && title !== project.title && update({ title: title.trim() })}
        className="w-full bg-transparent font-serif text-[28px] font-semibold tracking-tight text-[#0B2436] outline-none"
      />

      {/* 2-Column Multimodal Purpose & Goal Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[#E4E7E5] bg-white p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64716D]">Purpose</span>
            <button
              type="button"
              onClick={() => update({ purpose })}
              className="text-[11px] font-medium text-[#1F4D45] hover:underline"
            >
              Save
            </button>
          </div>
          <RichText
            key={`${project.id}-purpose`}
            value={purpose}
            onChange={setPurpose}
            label="Purpose"
            placeholder="Why does this project matter?"
          />
        </div>

        <div className="rounded-xl border border-[#E4E7E5] bg-white p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64716D]">Goal</span>
            <button
              type="button"
              onClick={() => update({ goal })}
              className="text-[11px] font-medium text-[#1F4D45] hover:underline"
            >
              Save
            </button>
          </div>
          <RichText
            key={`${project.id}-goal`}
            value={goal}
            onChange={setGoal}
            label="Goal"
            placeholder="What is the finite outcome?"
          />
        </div>
      </div>

      {/* Single Brand-Gradient Goal Progress Card */}
      <div className="rounded-xl border border-[#E4E7E5] bg-white p-5">
        <div className="mb-2.5 flex items-center justify-between text-sm">
          <span className="font-semibold text-[#0B2436]">Goal Progress</span>
          <span className="font-semibold text-[#1F4D45]">
            {doneCount} of {totalCount} actions done ({pct}%)
          </span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-[#F3F6F5]">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${pct}%`,
              background: "linear-gradient(90deg, #DCD5C3 0%, #B69B6C 50%, #1F4D45 100%)",
            }}
          />
        </div>
      </div>

      {/* Deliberate 3-Step Planning Stepper */}
      <div className="overflow-hidden rounded-2xl border border-[#E4E7E5] bg-white">
        <div className="grid grid-cols-3 border-b border-[#E4E7E5] bg-[#FAFAF8] p-2">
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
                  active ? "bg-white text-[#0B2436] shadow-xs" : "text-[#64716D] hover:text-[#0B2436]"
                }`}
              >
                <span
                  className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] text-white ${
                    active ? "bg-[#1F4D45]" : completed ? "bg-[#B69B6C]" : "bg-[#DCD5C3] text-[#0B2436]"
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
                <h2 className="text-sm font-semibold text-[#0B2436]">1. Brain Dump</h2>
                <button
                  type="button"
                  onClick={toggleSpeakDump}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    recording
                      ? "border-[#B4422D] bg-[#FCF2EF] text-[#B4422D]"
                      : "border-[#E4E7E5] bg-[#FAFAF8] text-[#0B2436] hover:bg-[#F3F6F5]"
                  }`}
                >
                  {recording ? "● Stop Speaking" : "🎤 Speak Actions"}
                </button>
              </div>
              <textarea
                value={dumpText}
                onChange={(e) => setDumpText(e.target.value)}
                rows={5}
                placeholder="One action or thought per line. Type or speak them in."
                className="w-full resize-none rounded-xl border border-[#E4E7E5] bg-[#FAFAF8] p-3.5 text-sm leading-relaxed text-[#252825] outline-none focus:border-[#1F4D45] focus:bg-white"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#64716D]">Nothing is scheduled yet.</span>
                <button
                  type="button"
                  onClick={runChunking}
                  disabled={chunking || !dumpText.trim()}
                  className="rounded-lg bg-[#1F4D45] px-4 py-2 text-xs font-medium text-white hover:bg-[#286459] disabled:opacity-40"
                >
                  {chunking ? "Chunking…" : "Next: Chunk with Helm →"}
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-[#0B2436]">2. Chunk Related Actions</h2>
              {chunks.length === 0 ? (
                <p className="text-xs text-[#64716D]">Add items in Step 1 first.</p>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {chunks.map((c, idx) => (
                    <div key={idx} className="rounded-xl border border-[#E4E7E5] bg-[#FAFAF8] p-4">
                      <div className="mb-2 text-xs font-semibold text-[#0B2436]">{c.title}</div>
                      <ul className="space-y-1.5">
                        {c.items.map((item, j) => (
                          <li key={j} className="rounded-lg bg-white px-3 py-2 text-sm text-[#252825]">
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
                  className="rounded-lg border border-[#E4E7E5] px-3.5 py-2 text-xs font-medium text-[#252825]"
                >
                  ← Back to Dump
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  disabled={chunks.length === 0}
                  className="rounded-lg bg-[#1F4D45] px-4 py-2 text-xs font-medium text-white disabled:opacity-40"
                >
                  Next: Review &amp; Schedule →
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-[#0B2436]">3. Review &amp; Schedule</h2>
              <div className="divide-y divide-[#E4E7E5] rounded-xl border border-[#E4E7E5]">
                {flatScheduled.map((item, idx) => {
                  const chosenDate = dates[item] || today();
                  const existing = loadByDate[chosenDate] ?? 0;
                  const heavy = existing >= 4;
                  return (
                    <div key={idx} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <span className="text-sm font-medium text-[#0B2436]">{item}</span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            heavy ? "bg-[#FCF2EF] text-[#B4422D]" : "bg-[#EAF1EF] text-[#1F4D45]"
                          }`}
                        >
                          {existing} items{heavy ? " (heavy)" : ""}
                        </span>
                        <input
                          type="date"
                          value={chosenDate}
                          onChange={(e) => setDates((prev) => ({ ...prev, [item]: e.target.value }))}
                          className="rounded-lg border border-[#E4E7E5] bg-[#FAFAF8] px-2.5 py-1 text-xs text-[#0B2436] outline-none"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="rounded-lg border border-[#E4E7E5] px-3.5 py-2 text-xs font-medium text-[#252825]"
                >
                  ← Back to Chunks
                </button>
                <button
                  type="button"
                  onClick={scheduleAll}
                  disabled={scheduling || flatScheduled.length === 0}
                  className="rounded-lg bg-[#1F4D45] px-4 py-2 text-xs font-medium text-white hover:bg-[#286459] disabled:opacity-40"
                >
                  {scheduling ? "Scheduling…" : "Schedule to Today"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active & Completed Project Actions */}
      <section className="rounded-2xl border border-[#E4E7E5] bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-[#0B2436]">Project Actions ({totalCount})</h2>
        {projectItems.length === 0 ? (
          <p className="text-xs text-[#64716D]">No actions yet. Use the Brain Dump above to add and schedule actions.</p>
        ) : (
          <div className="divide-y divide-[#EEF0F1]">
            {projectItems.map((item) => (
              <div key={item.id} className="flex items-center gap-3 py-2.5">
                <input
                  type="checkbox"
                  checked={!!item.done_at}
                  onChange={() => !item.done_at && completeItem(item.id)}
                  className="size-4 cursor-pointer accent-[#1F4D45]"
                />
                <span className={`flex-1 text-sm ${item.done_at ? "text-[#64716D] line-through" : "text-[#252825]"}`}>
                  {item.title}
                </span>
                {item.due_date && (
                  <span className="rounded-md bg-[#F3F6F5] px-2 py-0.5 text-[11px] text-[#64716D]">{item.due_date}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="border-t border-[#E4E7E5] pt-4 text-xs">
        {!deleting ? (
          <button onClick={() => setDeleting(true)} className="text-[#64716D] hover:text-[#B4422D]">
            Delete project…
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button onClick={remove} className="rounded-lg bg-[#B4422D] px-3 py-1.5 font-medium text-white">
              Confirm Delete
            </button>
            <button onClick={() => setDeleting(false)} className="rounded-lg border border-[#E4E7E5] px-3 py-1.5">
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
