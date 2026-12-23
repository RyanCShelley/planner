"use client";

import { useEffect, useRef, useState } from "react";
import { db, mutate, useAreas, useProjects } from "@/lib/data";
import { cleanDictation, extractImageList, transcribeAudio } from "@/lib/integrations";
import { fileAreas } from "@/lib/auto-area";
import { CalendarPlus, Camera, ChevronDown, FolderKanban, Mic, Sparkles, Square, X } from "lucide-react";
import { AreaBadge } from "./area-badge";
import { buttonClass } from "./ui/button";
import { RichText } from "./rich-text";
import { SchedulePicker } from "./schedule-picker";
import { INBOX_WHEN, onDate, whenLabel, type When } from "@/lib/when";
import { addDays, today } from "@/lib/dates";
import { useMobileDialog } from "./use-mobile-dialog";
import { HELM_BUSY, HelmWheel } from "./ui/helm-working";

export type CaptureMode = "text" | "voice" | "photo";

const sameWhen = (a: When, b: When) =>
  a.due_date === b.due_date && (a.due_window ?? null) === (b.due_window ?? null) && !a.due_time && !a.block_id && a.someday === b.someday;
type Control = "schedule" | "area" | "project" | null;

/** One reviewed, nonblank line per task. List markers from photos and pastes are dropped. */
export function draftLines(text: string) {
  return text.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").trim()).filter(Boolean);
}

/** A dictated run of sentences becomes one proposed task per sentence, which can be edited before saving. */
export function transcriptLines(text: string) {
  return text.trim().split(/(?<=[.!?])\s+/).map((part) => part.replace(/[.]$/, "").trim()).filter(Boolean);
}

const chip = "inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm font-medium text-navy hover:bg-surface-muted aria-expanded:border-primary aria-expanded:bg-primary-soft md:min-h-10";
const whenChip = "inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm font-semibold text-navy hover:bg-surface-muted aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary-hover md:min-h-10";
/** Voice and photo sit inside the text box: just an icon, until they have something to say. */
const tool = "inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium disabled:opacity-50 md:h-10 md:min-w-10";
const toolIdle = "text-primary hover:bg-primary-soft";
/** A tool button while Helm works on its result: full strength, in Helm blue, so the turning wheel reads clearly. */
const working = `bg-primary-soft text-primary ${HELM_BUSY}`;

/**
 * Quick Capture: one draft holding task lines, notes and links, filled by typing, voice or a photo of a list.
 * It opens with only the text box and When; notes, project and area wait under More options, since Helm files
 * a task by itself (Ryan, 2026-12-22).
 * Mac: right-hand panel beside the list. iPhone: bottom sheet. The draft survives closing and failed saves.
 */
export function CapturePanel({ open, mode, onClose, onSaved }: {
  open: boolean;
  mode: CaptureMode;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { areas } = useAreas();
  const [text, setText] = useState("");
  // The last dictation, cleaned and raw, so the person can switch back to exactly what they said.
  const [dictation, setDictation] = useState<{ clean: string; raw: string; showing: "clean" | "raw" } | null>(null);
  const [notes, setNotes] = useState("");
  const [notesKey, setNotesKey] = useState(0);
  const [when, setWhen] = useState<When>(INBOX_WHEN);
  const date = when.due_date;
  const [areaId, setAreaId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const { projects } = useProjects();
  const [control, setControl] = useState<Control>(null);
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [voice, setVoice] = useState<"idle" | "recording" | "transcribing" | "cleaning">("idle");
  const [recordSecs, setRecordSecs] = useState(0);
  const [reading, setReading] = useState(false);
  const [toolError, setToolError] = useState<{ tool: "voice" | "photo"; message: string } | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const voiceRef = useRef<HTMLButtonElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  // Ids are chosen here, so retrying a save whose response was lost can never create duplicates.
  const pending = useRef<{ key: string; ids: string[] } | null>(null);

  function close() {
    if (saving) return;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    onClose();
  }
  const { ref, error } = useMobileDialog(open, { panel: "side", onClose: close });

  useEffect(() => {
    if (!open) return;
    setToolError(null);
    const target = mode === "voice" ? voiceRef.current : mode === "photo" ? photoRef.current : textRef.current;
    requestAnimationFrame(() => target?.focus());
  }, [open, mode]);

  useEffect(() => {
    if (voice !== "recording") return;
    setRecordSecs(0);
    const id = setInterval(() => setRecordSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [voice]);

  const lines = draftLines(text);
  const area = areas.find((candidate) => candidate.id === areaId) ?? null;
  const busy = saving || voice !== "idle" || reading;

  function append(more: string[]) {
    if (!more.length) return;
    setText((prev) => [prev.trimEnd(), ...more].filter(Boolean).join("\n"));
    requestAnimationFrame(() => textRef.current?.focus());
  }

  async function toggleVoice() {
    setToolError(null);
    if (voice === "recording") {
      recorderRef.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => event.data.size > 0 && chunksRef.current.push(event.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || chunksRef.current[0]?.type });
        if (!blob.size) return setVoice("idle");
        setVoice("transcribing");
        try {
          const transcript = await transcribeAudio(blob);
          const heard = transcriptLines(transcript);
          if (!heard.length) {
            setToolError({ tool: "voice", message: "Nothing was heard. Try again." });
            return;
          }
          setVoice("cleaning");
          const cleaned = await cleanDictation(transcript);
          const lines = cleaned ?? heard;
          append(lines);
          setDictation(cleaned ? { clean: cleaned.join("\n"), raw: heard.join("\n"), showing: "clean" } : null);
        } catch {
          setToolError({ tool: "voice", message: "Couldn't transcribe. Your draft is unchanged; try again." });
        } finally {
          setVoice("idle");
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setVoice("recording");
    } catch {
      setVoice("idle");
      setToolError({ tool: "voice", message: "Microphone unavailable. Allow microphone access for Helm, or type instead." });
    }
  }

  // Swap the dictated block between the cleaned and the raw version, as long as it is still in the draft unchanged.
  const dictationShown = dictation && text.includes(dictation[dictation.showing]);
  function switchDictation() {
    if (!dictation || !dictationShown) return;
    const next = dictation.showing === "clean" ? "raw" : "clean";
    setText((prev) => prev.replace(dictation[dictation.showing], dictation[next]));
    setDictation({ ...dictation, showing: next });
  }

  async function readPhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setToolError(null);
    setReading(true);
    try {
      const found = (await extractImageList(file)).map((line) => line.trim()).filter(Boolean);
      if (found.length) append(found);
      else setToolError({ tool: "photo", message: "No list was found in that photo." });
    } catch {
      setToolError({ tool: "photo", message: "Couldn't read the photo. Your draft is unchanged; try again." });
    } finally {
      input.value = "";
      setReading(false);
    }
  }

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    if (!lines.length || busy) return;
    setSaving(true);
    try {
      const fields = { notes: notes || null, area_id: areaId ?? project?.area_id ?? null, project_id: projectId, ...when };
      const key = JSON.stringify([lines, fields]);
      if (pending.current?.key !== key) pending.current = { key, ids: lines.map(() => crypto.randomUUID()) };
      const ids = pending.current.ids;
      const ok = await mutate(db().from("items").upsert(lines.map((title, index) => ({ id: ids[index], title, ...fields })),
        { onConflict: "id", ignoreDuplicates: true }));
      const count = lines.length === 1 ? "Task" : `${lines.length} tasks`;
      const message = date ? `${count} scheduled for ${whenLabel({ ...when, due_time: null })}`
        : when.someday ? `${count === "Task" ? "Saved" : `Saved ${count}`} to Someday` : `${count === "Task" ? "Saved" : `Saved ${count}`}, no date yet`;
      if (!ok) return; // The draft stays as it was; the error shows in the panel.
      const savedIds = pending.current?.ids ?? [];
      pending.current = null;
      setDictation(null);
      setText("");
      setNotes("");
      setNotesKey((k) => k + 1);
      setWhen(INBOX_WHEN);
      setAreaId(null);
      setProjectId(null);
      setControl(null);
      setMore(false);
      onSaved(message);
      onClose();
      // Not in a project: Helm files it now, by area and work or personal (Change in the toast).
      if (!fields.project_id && savedIds.length) void fileAreas(savedIds);
    } finally {
      setSaving(false);
    }
  }

  const toggle = (next: Exclude<Control, null>) => setControl((current) => (current === next ? null : next));
  const saveLabel = saving ? "Saving…"
    : lines.length > 1 ? `Save ${lines.length} tasks`
    : date ? `Save · ${whenLabel({ ...when, due_time: null })}` : when.someday ? "Save to Someday" : "Save";

  const t = today();
  const quick: [string, When][] = [
    ["Today", onDate(t)], ["Tomorrow", onDate(addDays(t, 1))],
  ];
  // Anything the two quick days don't cover (a week, another day, a time, Someday) shows on the Pick a day button.
  const picked = (!!date || !!when.someday) && !quick.some(([, value]) => sameWhen(when, value));
  const project = projects.find((p) => p.id === projectId) ?? null;
  // What More options holds, so nothing is set out of sight while it is closed.
  const extras = [notes && "Notes", project?.title, area?.name].filter(Boolean).join(" · ");

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      aria-labelledby="capture-title"
      onCancel={(event) => { event.preventDefault(); close(); }}
      className="fixed inset-x-0 bottom-[var(--sheet-bottom,0px)] top-auto m-0 max-h-[var(--sheet-height,90dvh)] w-full max-w-none flex-col overflow-hidden rounded-t-[var(--radius-panel)] bg-white p-0 text-navy shadow-2xl backdrop:bg-[#0B2436]/40 open:flex md:z-40 md:inset-y-0 md:left-auto md:right-0 md:h-dvh md:max-h-none md:w-[25rem] md:rounded-none md:border-l md:border-line md:shadow-[-12px_0_32px_rgba(11,36,54,0.10)]"
    >
      <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between border-b border-line px-4 py-2 md:h-16 md:px-5">
          <h2 id="capture-title" className="text-lg font-semibold text-navy">Quick Capture</h2>
          <button type="button" aria-label="Close capture" disabled={saving} onClick={close}
            className="grid size-11 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-surface-muted hover:text-navy"><X className="size-5" aria-hidden="true" /></button>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
          <div>
            <div className="rounded-[var(--radius-card)] border border-line bg-white focus-within:border-primary">
              <textarea
                ref={textRef}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  // Mac: Enter saves and Shift+Enter starts another task. iPhone: Return starts another task.
                  const touch = window.matchMedia("(pointer: coarse)").matches;
                  if (event.key === "Enter" && !event.shiftKey && !touch && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void save();
                  }
                }}
                rows={3}
                aria-label="Task text"
                aria-describedby="capture-hint"
                placeholder="Capture anything…"
                className="block w-full resize-none bg-transparent px-3 pt-3 text-base leading-relaxed text-navy outline-none [field-sizing:content] min-h-24 max-h-60 placeholder:text-muted"
              />
              <div className="flex items-center gap-1 pb-1 pl-3 pr-1">
                <p id="capture-hint" className="min-w-0 flex-1 text-xs text-muted">One task per line</p>
                <label className={`${tool} cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${reading ? `pointer-events-none ${working}` : `${toolIdle} ${saving || voice !== "idle" ? "pointer-events-none opacity-50" : ""}`}`}>
                  {reading ? <HelmWheel className="size-4" /> : <Camera className="size-5" aria-hidden="true" />}
                  {reading && "Reading photo…"}
                  <input ref={photoRef} type="file" accept="image/*" capture="environment" onChange={readPhoto}
                    disabled={saving || reading || voice !== "idle"} aria-label="Upload photo list" className="sr-only" />
                </label>
                <button ref={voiceRef} type="button" onClick={() => void toggleVoice()} disabled={saving || reading || voice === "transcribing" || voice === "cleaning"}
                  aria-label={voice === "recording" ? "Stop recording" : "Start voice recording"}
                  className={`${tool} ${voice === "recording" ? "bg-danger-bg text-danger" : voice === "transcribing" || voice === "cleaning" ? working : toolIdle}`}>
                  {voice === "recording" ? <Square className="size-4 fill-current" aria-hidden="true" />
                    : voice === "transcribing" || voice === "cleaning" ? <HelmWheel className="size-4" /> : <Mic className="size-5" aria-hidden="true" />}
                  {voice === "recording" ? `Stop · 0:${String(recordSecs).padStart(2, "0")}` : voice === "transcribing" ? "Transcribing…" : voice === "cleaning" ? "Cleaning up…" : null}
                </button>
              </div>
            </div>
            {toolError && <p role="alert" className="px-1 pt-1 text-sm text-danger">{toolError.message}</p>}
            {dictationShown && (
              <p className="flex items-center gap-1.5 px-1 text-xs text-muted">
                <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                {dictation!.showing === "clean" ? "Helm cleaned up your dictation." : "Showing exactly what you said."}
                <button type="button" onClick={switchDictation} className="font-medium text-primary hover:underline">
                  {dictation!.showing === "clean" ? "Show original" : "Show cleaned up"}
                </button>
              </p>
            )}
          </div>

          {lines.length > 1 && (
            <div aria-live="polite" className="rounded-[var(--radius-card)] border border-line bg-surface-muted p-3">
              <p className="text-sm font-semibold">{lines.length} tasks will be saved</p>
              <ol aria-label="Tasks to save" className="mt-1 list-decimal space-y-0.5 pl-5 text-sm">
                {lines.map((line, index) => <li key={index} className="break-words">{line}</li>)}
              </ol>
            </div>
          )}

          <div className="space-y-2">
            <div role="group" aria-label="When?" className="flex flex-wrap gap-1.5">
              {quick.map(([label, value]) => {
                const on = !control && sameWhen(when, value);
                return (
                  <button key={label} type="button" aria-pressed={on} className={whenChip}
                    onClick={() => { setWhen(on ? INBOX_WHEN : value); setControl(null); }}>
                    {label}
                  </button>
                );
              })}
              <button type="button" aria-pressed={control === "schedule" || picked} aria-expanded={control === "schedule"}
                onClick={() => toggle("schedule")} className={whenChip}>
                <CalendarPlus className="size-4" aria-hidden="true" />{picked ? whenLabel(when) : "Pick a day"}
              </button>
            </div>
            {control === "schedule" && (
              <SchedulePicker value={when} onPick={(next) => { setWhen(next); setControl(null); }} onTime={setWhen} />
            )}
          </div>

          <div>
            <button type="button" aria-expanded={more} aria-controls="capture-more"
              onClick={() => { setMore((open) => !open); setControl(null); }}
              className="-ml-1 inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-[var(--radius-control)] px-1 text-sm font-medium text-muted hover:text-navy md:min-h-10">
              <ChevronDown className={`size-4 shrink-0 transition-transform ${more ? "rotate-180" : ""}`} aria-hidden="true" />
              <span className="shrink-0">More options</span>
              {!more && extras && <span className="truncate text-navy">{extras}</span>}
            </button>
            {more && (
              <div id="capture-more" className="space-y-3 pt-1">
                <div className="rounded-[var(--radius-card)] border border-line bg-white p-3 focus-within:border-primary">
                  <RichText key={notesKey} value={notes} onChange={setNotes} label="Notes and links" placeholder="Notes or links" minimal />
                  {lines.length > 1 && notes && <p className="mt-1 text-xs text-muted">Notes are added to each task.</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={chip} aria-expanded={control === "project"} aria-label={`Project: ${project?.title ?? "none"}`}
                    onClick={() => toggle("project")}>
                    <FolderKanban className="size-4 text-muted" aria-hidden="true" /><span className="max-w-40 truncate">{project?.title ?? "Project"}</span>
                  </button>
                  <button type="button" className={chip} aria-expanded={control === "area"} aria-label={`Area: ${area?.name ?? "none"}`}
                    onClick={() => toggle("area")}>
                    {area ? <AreaBadge area={area} size="md" /> : <>Area</>}
                  </button>
                </div>
                {control === "project" && (
                  <div role="group" aria-label="Choose project" className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
                    <button type="button" aria-pressed={!projectId} onClick={() => { setProjectId(null); setControl(null); }}
                      className="min-h-10 rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm font-medium aria-pressed:border-primary aria-pressed:bg-primary-soft">Not in a project</button>
                    {projects.filter((p) => p.status !== "done").map((p) => (
                      <button key={p.id} type="button" aria-pressed={projectId === p.id} onClick={() => { setProjectId(p.id); setControl(null); }}
                        className="min-h-10 rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm font-medium aria-pressed:border-primary aria-pressed:bg-primary-soft">{p.title}</button>
                    ))}
                  </div>
                )}
                {control === "area" && (
                  <div role="group" aria-label="Choose area" className="flex flex-wrap gap-2">
                    <button type="button" aria-pressed={!areaId} onClick={() => setAreaId(null)}
                      className="min-h-11 rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm font-medium aria-pressed:border-primary aria-pressed:bg-primary-soft">No area</button>
                    {[...areas].sort((a, b) => a.sort - b.sort).map((candidate) => (
                      <button key={candidate.id} type="button" aria-pressed={areaId === candidate.id} aria-label={candidate.name}
                        onClick={() => setAreaId(candidate.id)}
                        className="min-h-11 rounded-[var(--radius-control)] border border-line bg-white px-3 aria-pressed:border-primary aria-pressed:bg-primary-soft">
                        <AreaBadge area={candidate} size="md" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <footer className="shrink-0 space-y-2 border-t border-line bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:px-5">
          {error && <p role="alert" className="text-sm text-danger">{error} Your draft is still here; try again.</p>}
          <div className="flex items-center gap-2">
            <button type="submit" disabled={busy || !lines.length}
              aria-label={saveLabel} className={buttonClass("primary", "lg", "min-w-0 flex-1 px-3")}>
              <span className="truncate md:hidden">{!saving && lines.length > 1 ? `Save ${lines.length}` : saveLabel}</span>
              <span className="hidden truncate md:inline">{saveLabel}</span>
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
