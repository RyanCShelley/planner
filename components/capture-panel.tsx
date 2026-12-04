"use client";

import { useEffect, useRef, useState } from "react";
import { db, mutate, useAreas } from "@/lib/data";
import { cleanDictation, extractImageList, transcribeAudio } from "@/lib/integrations";
import { fileAreas } from "@/lib/auto-area";
import { usePathname, useRouter } from "next/navigation";
import { Calendar, Camera, Mic, Sparkles, Square, Star, X } from "lucide-react";
import { AreaBadge } from "./area-badge";
import { buttonClass } from "./ui/button";
import { RichText } from "./rich-text";
import { SchedulePicker } from "./schedule-picker";
import { INBOX_WHEN, whenLabel, type When } from "@/lib/when";
import { useMobileDialog } from "./use-mobile-dialog";
import { HELM_BUSY, HelmWheel } from "./ui/helm-working";

export const ORGANIZE_EVENT = "helm:organize";

export type CaptureMode = "text" | "voice" | "photo";
type SaveAs = "task" | "note" | "idea" | "quote";
type Control = "schedule" | "area" | "priority" | null;

function escapeHtml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** One reviewed, nonblank line per task. List markers from photos and pastes are dropped. */
export function draftLines(text: string) {
  return text.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").trim()).filter(Boolean);
}

/** A dictated run of sentences becomes one proposed task per sentence, which can be edited before saving. */
export function transcriptLines(text: string) {
  return text.trim().split(/(?<=[.!?])\s+/).map((part) => part.replace(/[.]$/, "").trim()).filter(Boolean);
}

const chip = "inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm font-medium text-navy hover:bg-surface-muted aria-expanded:border-primary aria-expanded:bg-primary-soft md:min-h-10";
const tool = "inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm font-medium text-navy hover:bg-surface-muted disabled:opacity-50 md:min-h-10";
/** A tool button while Helm works on its result: full strength, in Helm blue, so the turning wheel reads clearly. */
const working = `border-primary/30 bg-primary-soft text-primary ${HELM_BUSY}`;

/**
 * Quick Capture: one draft holding task lines, notes and links, filled by typing, voice or a photo of a list.
 * Mac: right-hand panel beside the list. iPhone: bottom sheet. The draft survives closing and failed saves.
 */
export function CapturePanel({ open, mode, onClose, onSaved }: {
  open: boolean;
  mode: CaptureMode;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { areas } = useAreas();
  const router = useRouter();
  const pathname = usePathname();
  const [text, setText] = useState("");
  // The last dictation, cleaned and raw, so the person can switch back to exactly what they said.
  const [dictation, setDictation] = useState<{ clean: string; raw: string; showing: "clean" | "raw" } | null>(null);
  const [notes, setNotes] = useState("");
  const [notesKey, setNotesKey] = useState(0);
  const [when, setWhen] = useState<When>(INBOX_WHEN);
  const date = when.due_date;
  const [areaId, setAreaId] = useState<string | null>(null);
  const [must, setMust] = useState(false);
  const [saveAs, setSaveAs] = useState<SaveAs>("task");
  const [control, setControl] = useState<Control>(null);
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
  const toNotes = saveAs === "note" || saveAs === "quote";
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

  async function save(event?: React.FormEvent, organize = false) {
    event?.preventDefault();
    if (!lines.length || busy) return;
    setSaving(true);
    try {
      let ok: boolean;
      let message: string;
      if (toNotes) {
        const title = lines[0].slice(0, 80);
        const rest = lines.slice(1).map((line) => `<p>${escapeHtml(line)}</p>`).join("");
        const body = rest + (notes || "") || `<p>${escapeHtml(lines[0])}</p>`;
        ok = await mutate(db().from("notes").insert({ title, body, kind: saveAs, area_id: areaId }));
        message = saveAs === "quote" ? "Saved quote to Notes" : "Saved to Notes";
      } else {
        const fields = { notes: notes || null, area_id: areaId, must, ...when };
        const key = JSON.stringify([lines, fields]);
        if (pending.current?.key !== key) pending.current = { key, ids: lines.map(() => crypto.randomUUID()) };
        const ids = pending.current.ids;
        ok = await mutate(db().from("items").upsert(lines.map((title, index) => ({ id: ids[index], title, ...fields })),
          { onConflict: "id", ignoreDuplicates: true }));
        const count = lines.length === 1 ? "Task" : `${lines.length} tasks`;
        message = date ? `${count} scheduled for ${whenLabel({ ...when, due_time: null })}`
          : `${count === "Task" ? "Saved" : `Saved ${count}`} to ${when.someday ? "Someday" : "Inbox"}`;
      }
      if (!ok) return; // The draft stays as it was; the error shows in the panel.
      const savedIds = pending.current?.ids ?? [];
      pending.current = null;
      setDictation(null);
      setText("");
      setNotes("");
      setNotesKey((k) => k + 1);
      setWhen(INBOX_WHEN);
      setAreaId(null);
      setMust(false);
      setSaveAs("task");
      setControl(null);
      onSaved(organize ? `${message}. Helm is organizing…` : message);
      onClose();
      // Saved without an area and not sent to Organize: Helm files it now (Undo in the toast).
      if (!toNotes && !organize && !areaId && savedIds.length) void fileAreas(savedIds);
      if (organize && savedIds.length) {
        // Already on the Inbox: tell it directly. Anywhere else: open it with the ids to organize.
        if (pathname === "/inbox") window.dispatchEvent(new CustomEvent(ORGANIZE_EVENT, { detail: savedIds }));
        else router.push(`/inbox?organize=${savedIds.join(",")}`);
      }
    } finally {
      setSaving(false);
    }
  }

  const toggle = (next: Exclude<Control, null>) => setControl((current) => (current === next ? null : next));
  const scheduleLabel = whenLabel(when) ?? "Schedule";
  const saveLabel = saving ? "Saving…"
    : toNotes ? "Save to Notes"
    : lines.length > 1 ? `Save ${lines.length} tasks`
    : date ? "Schedule" : when.someday ? "Save to Someday" : "Save to Inbox";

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
              className="w-full resize-y rounded-[var(--radius-card)] border border-line bg-white p-3 text-base leading-relaxed text-navy outline-none placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
            <p id="capture-hint" className="px-1 pt-1 text-xs text-muted">One task per line. Saved to your Inbox unless you schedule it.</p>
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
              <p className="text-sm font-semibold">{toNotes ? "Saves as one note" : `${lines.length} tasks will be saved`}</p>
              {!toNotes && (
                <ol aria-label="Tasks to save" className="mt-1 list-decimal space-y-0.5 pl-5 text-sm">
                  {lines.map((line, index) => <li key={index} className="break-words">{line}</li>)}
                </ol>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <button ref={voiceRef} type="button" onClick={() => void toggleVoice()} disabled={saving || reading || voice === "transcribing" || voice === "cleaning"}
                aria-label={voice === "recording" ? "Stop recording" : "Start voice recording"}
                className={`${tool} ${voice === "recording" ? "border-danger bg-danger-bg text-danger" : voice === "transcribing" || voice === "cleaning" ? working : ""}`}>
                {voice === "recording" ? <Square className="size-4 fill-current" aria-hidden="true" />
                  : voice === "transcribing" || voice === "cleaning" ? <HelmWheel className="size-4" /> : <Mic className="size-4" aria-hidden="true" />}
                {voice === "recording" ? `Stop · 0:${String(recordSecs).padStart(2, "0")}` : voice === "transcribing" ? "Transcribing…" : voice === "cleaning" ? "Cleaning up…" : "Voice"}
              </button>
              <label className={`${tool} cursor-pointer focus-within:outline ${reading ? `pointer-events-none ${working}` : saving || voice !== "idle" ? "pointer-events-none opacity-50" : ""}`}>
                {reading ? <HelmWheel className="size-4" /> : <Camera className="size-4" aria-hidden="true" />}
                {reading ? "Reading photo…" : "Photo"}
                <input ref={photoRef} type="file" accept="image/*" capture="environment" onChange={readPhoto}
                  disabled={saving || reading || voice !== "idle"} aria-label="Upload photo list" className="sr-only" />
              </label>
            </div>
            {toolError && <p role="alert" className="text-sm text-danger">{toolError.message}</p>}
          </div>

          <div className="rounded-[var(--radius-card)] border border-line bg-white p-3">
            <RichText key={notesKey} value={notes} onChange={setNotes} label="Notes and links" placeholder="Notes or links (optional)" minimal />
            {!toNotes && lines.length > 1 && notes && <p className="mt-1 text-xs text-muted">Notes are added to each task.</p>}
          </div>

          <div className="flex flex-wrap gap-2">
            {!toNotes && (
              <button type="button" className={chip} aria-expanded={control === "schedule"} aria-label={`Schedule: ${scheduleLabel !== "Schedule" ? scheduleLabel : "not scheduled"}`}
                onClick={() => toggle("schedule")}>
                <Calendar className="size-4 text-muted" aria-hidden="true" />{scheduleLabel}
              </button>
            )}
            <button type="button" className={chip} aria-expanded={control === "area"} aria-label={`Area: ${area?.name ?? "none"}`}
              onClick={() => toggle("area")}>
              {area ? <AreaBadge area={area} size="md" /> : <>Area</>}
            </button>
            {!toNotes && (
              <button type="button" className={chip} aria-expanded={control === "priority"} aria-label={`Priority: ${must ? "Must do" : "normal"}`}
                onClick={() => toggle("priority")}>
                <Star className={`size-4 ${must ? "fill-[var(--brand-sunlight)] text-[var(--sun-strong)]" : "text-muted"}`} aria-hidden="true" />{must ? "Must do" : "Priority"}
              </button>
            )}
          </div>

          {control === "schedule" && !toNotes && (
            <SchedulePicker value={when} onPick={(next) => { setWhen(next); setControl(null); }} onTime={setWhen} />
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
          {control === "priority" && !toNotes && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={must} onChange={(event) => setMust(event.target.checked)} className="size-5 accent-accent" />
              Must do
            </label>
          )}
        </div>
        <footer className="shrink-0 space-y-2 border-t border-line bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:px-5">
          {error && <p role="alert" className="text-sm text-danger">{error} Your draft is still here; try again.</p>}
          <div className="flex items-center gap-2">
            <label className="flex min-h-11 shrink-0 items-center gap-1.5 text-sm text-muted">
              <span className="sr-only">Save as</span>
              <select value={saveAs} onChange={(event) => setSaveAs(event.target.value as SaveAs)}
                className="min-h-11 rounded-[var(--radius-control)] border border-line bg-white px-2 text-base text-navy md:min-h-10 md:text-sm">
                <option value="task">Task</option>
                <option value="idea">Idea</option>
                <option value="note">Note</option>
                <option value="quote">Quote</option>
              </select>
            </label>
            {!toNotes && !date && !when.someday && (
              <button type="button" disabled={busy || !lines.length} onClick={() => void save(undefined, true)}
                title="Save to Inbox, then let Helm suggest an area and project for each task"
                className={buttonClass("secondary", "lg", "shrink-0 px-3")}>
                <Sparkles className="size-4 text-primary" aria-hidden="true" />Organize
              </button>
            )}
            <button type="submit" disabled={busy || !lines.length}
              aria-label={saveLabel} className={buttonClass("primary", "lg", "min-w-0 flex-1 px-3")}>
              <span className="truncate md:hidden">{!saving && !toNotes && lines.length > 1 ? `Save ${lines.length}` : saveLabel}</span>
              <span className="hidden truncate md:inline">{saveLabel}</span>
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
