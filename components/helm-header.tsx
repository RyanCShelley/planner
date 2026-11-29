"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AskHelmDrawer } from "./ask-helm-drawer";
import { HelmMark } from "./helm-mark";
import { TaskWhen } from "./task-when";
import { useMobileDialog } from "./use-mobile-dialog";
import { OPEN_ASK_HELM, OPEN_CAPTURE, db, mutate, showError } from "@/lib/data";
import {
  connectGoogleCalendar,
  enablePushNotifications,
  extractImageList,
  sendTestNotification,
  transcribeAudio,
} from "@/lib/integrations";

type CaptureMode = "text" | "voice" | "photo";
type CaptureTag = "" | "task" | "note" | "idea" | "quote";

function noteHtml(text: string) {
  return text.split(/\r?\n/).map((line) => `<p>${line.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</p>`).join("");
}

export function HelmHeader() {
  const [askOpen, setAskOpen] = useState(false);
  const [askPrompt, setAskPrompt] = useState<string>("");
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureMode, setCaptureMode] = useState<CaptureMode>("text");
  const [captureTag, setCaptureTag] = useState<CaptureTag>("");
  const [captureDate, setCaptureDate] = useState("");
  const [captureTime, setCaptureTime] = useState("");
  const [captureText, setCaptureText] = useState("");
  const [captureNotes, setCaptureNotes] = useState("");
  const [capturing, setCapturing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const { ref: captureDialog, error: captureError } = useMobileDialog(captureOpen);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  function flashToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  }

  useEffect(() => {
    const onCapture = (e: Event) => {
      const mode = (e as CustomEvent<CaptureMode>).detail || "text";
      setCaptureMode(mode);
      setCaptureTag("");
      setCaptureOpen(true);
    };
    const onAsk = (e: Event) => {
      const prompt = (e as CustomEvent<string>).detail || "";
      setAskPrompt(prompt);
      setAskOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCaptureMode("text");
        setCaptureTag("");
        setCaptureOpen(true);
      }
    };
    window.addEventListener(OPEN_CAPTURE, onCapture);
    window.addEventListener(OPEN_ASK_HELM, onAsk);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_CAPTURE, onCapture);
      window.removeEventListener(OPEN_ASK_HELM, onAsk);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    setRecordSecs(0);
    const id = setInterval(() => setRecordSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  function closeCapture() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
    }
    setCaptureOpen(false);
  }

  async function handleEnablePush() {
    setStatusMsg("Enabling notifications…");
    try {
      if (!(await enablePushNotifications())) {
        setStatusMsg(null);
        return;
      }
      const { sent, devices } = await sendTestNotification();
      setStatusMsg(sent ? `Test sent to ${sent} of ${devices} registered devices.` : "No device accepted the test notification.");
    } catch (error) {
      setStatusMsg(error instanceof Error ? error.message : "Could not enable or test notifications.");
    }
  }

  async function saveCapture(e?: React.FormEvent) {
    e?.preventDefault();
    const lines = captureText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length || capturing) return;
    setCapturing(true);
    try {
      if (captureTag === "note" || captureTag === "quote") {
        const title = lines[0].slice(0, 80);
        const body = noteHtml([...(lines.length > 1 ? lines.slice(1) : lines), captureNotes.trim()].filter(Boolean).join("\n"));
        if (!(await mutate(db().from("notes").insert({ title, body, kind: captureTag })))) return;
        flashToast(captureTag === "quote" ? "Saved quote to Notes" : "Saved to Notes");
      } else {
        const schedule = captureDate ? { due_date: captureDate, due_time: captureTime || null } : {};
        const notes = captureNotes.trim() ? noteHtml(captureNotes.trim()) : null;
        const saved = await mutate(db().from("items").insert(lines.map((title) => ({ title, notes, ...schedule }))));
        if (!saved) return;
        flashToast(captureDate ? "Tasks scheduled" : lines.length === 1 ? "Saved to Inbox" : `Saved ${lines.length} items to Inbox`);
      }
      setCaptureText("");
      setCaptureNotes("");
      setCaptureDate("");
      setCaptureTime("");
      setCaptureTag("");
      setCaptureOpen(false);
    } finally {
      setCapturing(false);
    }
  }

  async function toggleVoiceRecord() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => ev.data.size > 0 && chunksRef.current.push(ev.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || chunksRef.current[0]?.type });
        if (!blob.size) return;
        setCapturing(true);
        try {
          const text = await transcribeAudio(blob);
          if (text.trim()) {
            setCaptureText((prev) => (prev ? `${prev}\n${text.trim()}` : text.trim()));
            setCaptureMode("text");
          }
        } catch {
          showError("Could not transcribe the recording.");
        } finally {
          setCapturing(false);
        }
      };
      recorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setRecording(false);
      showError("Could not access the microphone.");
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setCapturing(true);
    try {
      const lines = await extractImageList(file);
      if (lines.length) {
        setCaptureText((prev) => (prev ? `${prev}\n${lines.join("\n")}` : lines.join("\n")));
        setCaptureMode("text");
      }
    } catch {
      showError("Could not read the photo.");
    } finally {
      setCapturing(false);
      input.value = "";
    }
  }

  return (
    <>
      <header className="sticky top-0 z-30 flex min-h-[60px] shrink-0 items-center justify-between border-b border-[#E4E7E5] bg-white px-4 pt-[env(safe-area-inset-top)] md:h-14 md:min-h-0 md:justify-end md:px-6 md:pt-0">
        {/* Mobile Brand Lockup */}
        <Link href="/actions" className="flex shrink-0 items-center gap-2 font-semibold text-[#0B2436] md:hidden">
          <HelmMark className="h-7 w-10 text-[#0B2436]" />
          <span className="text-[20px] font-bold tracking-[-0.6px] whitespace-nowrap">Helm</span>
        </Link>

        <div className="flex shrink-0 items-center gap-2 md:gap-2.5">
          {/* Mobile Notification Bell Icon (44x44 touch target) */}
          <button
            type="button"
            onClick={() => setSetupOpen((v) => !v)}
            aria-label="Sync and Alerts"
            className="relative grid size-11 place-items-center rounded-full text-[#0B2436] transition hover:bg-[#F3F6F5] md:hidden"
          >
            <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
          </button>

          {/* Desktop Sync & Alerts Pill */}
          <button
            type="button"
            onClick={() => setSetupOpen((v) => !v)}
            className="hidden h-9 items-center whitespace-nowrap rounded-full border border-[#E4E7E5] bg-[#F8F8F6] px-3.5 text-xs font-medium text-[#0B2436] transition hover:bg-[#F3F6F5] md:inline-flex"
          >
            Sync &amp; Alerts
          </button>

          {/* Ask Helm AI Pill (Compact on mobile, unchanged on desktop) */}
          <button
            type="button"
            onClick={() => {
              setAskPrompt("");
              setAskOpen(true);
            }}
            className="hidden h-10 shrink-0 md:inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0B2436] px-3.5 text-xs font-medium text-white transition hover:bg-[#173C50] md:h-9 md:gap-2"
          >
            <HelmMark className="h-4 w-6 text-white md:h-5 md:w-7" />
            <span>Ask Helm</span>
          </button>

          {/* Desktop + Capture Pill (Removed from mobile header; mobile uses floating FAB) */}
          <button
            type="button"
            onClick={() => {
              setCaptureMode("text");
              setCaptureTag("");
              setCaptureOpen(true);
            }}
            aria-label="Quick Capture"
            className="hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#1F4D45] px-4 text-xs font-medium text-white transition hover:bg-[#286459] md:inline-flex"
          >
            <span>+ Capture</span>
            <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] text-white/90">⌘K</span>
          </button>
        </div>

        {setupOpen && (
          <div className="absolute right-4 top-full z-40 mt-2 w-72 rounded-xl border border-[#E4E7E5] bg-white p-4 shadow-xl md:right-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#64716D]">Sync &amp; Alerts</span>
              <button onClick={() => setSetupOpen(false)} className="grid size-8 place-items-center rounded-full text-xs text-[#64716D] hover:bg-[#F3F6F5] hover:text-[#0B2436]">
                ✕
              </button>
            </div>
            <div className="space-y-2">
              <button
                onClick={connectGoogleCalendar}
                className="min-h-[44px] w-full rounded-lg border border-[#E4E7E5] bg-[#F8F8F6] px-3 py-2 text-left text-xs font-medium text-[#0B2436] hover:border-[#1F4D45]"
              >
                Connect Google Calendar
              </button>
              <button
                onClick={handleEnablePush}
                className="min-h-[44px] w-full rounded-lg bg-[#1F4D45] px-3 py-2 text-left text-xs font-medium text-white hover:bg-[#286459]"
              >
                Enable Phone &amp; Desktop Notifications
              </button>
              {statusMsg && <p role="status" className="pt-1 text-xs text-[#64716D]">{statusMsg}</p>}
            </div>
          </div>
        )}
      </header>

      {/* Quick Capture: Bottom Sheet on Mobile, Centered Modal on Desktop */}
      {captureOpen && (
        <dialog
          ref={captureDialog}
          aria-labelledby="capture-title"
          onCancel={(event) => { event.preventDefault(); if (!capturing) closeCapture(); }}
          className="fixed inset-x-0 bottom-[var(--sheet-bottom,0px)] top-auto m-0 max-h-[var(--sheet-height,90dvh)] w-full max-w-none overflow-hidden rounded-t-2xl bg-surface p-0 text-text shadow-xl backdrop:bg-black/40 md:inset-0 md:m-auto md:max-w-lg md:rounded-2xl"
        >
          <form onSubmit={saveCapture} className="flex max-h-[var(--sheet-height,90dvh)] flex-col">
            <header className="flex shrink-0 items-center justify-between border-b border-line px-4 py-1.5">
              <h2 id="capture-title" className="font-semibold">Quick Capture</h2>
              <button type="button" aria-label="Close capture" disabled={capturing} onClick={closeCapture}
                className="min-h-11 min-w-11 rounded-lg text-xl hover:bg-bg">×</button>
            </header>
            <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-4">
              {captureMode === "text" && (
                <div className="space-y-2">
                  <textarea
                    value={captureText}
                    onChange={(e) => setCaptureText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        saveCapture();
                      }
                    }}
                    rows={3}
                    ref={(input) => { if (input) input.autofocus = true; }}
                    aria-label="Task text"
                    placeholder="What's on your mind?"
                    className="w-full resize-none rounded-xl border border-[#E4E7E5] bg-[#FAFAF8] p-3.5 text-base leading-relaxed text-[#252825] outline-none focus:border-[#1F4D45] focus:bg-white"
                  />
                  <textarea
                    aria-label="Notes and links"
                    placeholder="Notes or links (optional)"
                    value={captureNotes}
                    onChange={(event) => setCaptureNotes(event.target.value)}
                    rows={2}
                    className="w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-base text-text outline-none focus:border-accent"
                  />
                </div>
              )}

              {captureMode === "voice" && (
                <div className="flex flex-col items-center gap-4 py-6">
                  <button
                    type="button"
                    onClick={toggleVoiceRecord}
                    aria-label={recording ? "Stop recording" : "Start voice recording"}
                    className={`grid size-16 place-items-center rounded-full text-2xl text-white transition ${
                      recording ? "animate-pulse bg-[#B4422D] ring-8 ring-[#B4422D]/20" : "bg-[#1F4D45] hover:bg-[#286459]"
                    }`}
                  >
                    🎤
                  </button>
                  <div className="flex h-6 items-end gap-1.5">
                    {[12, 22, 16, 24, 14].map((h, i) => (
                      <span
                        key={i}
                        className={`w-1 rounded-full transition-all ${
                          recording ? "animate-bounce bg-[#B4422D]" : "bg-[#DCD5C3]"
                        }`}
                        style={{ height: recording ? `${h}px` : "6px", animationDelay: `${i * 90}ms` }}
                      />
                    ))}
                  </div>
                  <p className="text-xs font-medium text-[#64716D]">
                    {capturing
                      ? "Transcribing with Whisper…"
                      : recording
                        ? `Listening… 0:${String(recordSecs).padStart(2, "0")} · Tap to stop`
                        : "Tap mic to start recording"}
                  </p>
                </div>
              )}

              {captureMode === "photo" && (
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed focus-within:outline border-[#DCD5C3] bg-[#FAFAF8] px-6 py-10 text-center transition hover:border-[#1F4D45]">
                  <span className="text-2xl">📷</span>
                  <span className="text-sm font-medium text-[#0B2436]">
                    {capturing ? "Reading list from photo…" : "Snap or upload a handwritten list"}
                  </span>
                  <span className="text-xs text-[#64716D]">Each line becomes an Inbox item</span>
                  <input type="file" accept="image/*" capture="environment" onChange={handlePhotoUpload} aria-label="Upload photo list" className="sr-only" />
                </label>
              )}

              {captureMode === "text" && captureTag !== "note" && captureTag !== "quote" && (
                <TaskWhen date={captureDate || null} time={captureTime || null} onChange={(date, time) => {
                  setCaptureDate(date ?? "");
                  setCaptureTime(time ?? "");
                }} />
              )}
              <details open={captureMode !== "text" ? true : undefined}>
                <summary className="min-h-11 cursor-pointer px-2 py-2.5 text-sm font-medium">Capture options</summary>
                <div className="flex flex-wrap gap-2">
                  {(["text", "voice", "photo"] as const).map((mode) => (
                    <button key={mode} type="button" aria-pressed={captureMode === mode} disabled={capturing || recording}
                      className="min-h-11 rounded-lg border border-line px-3 text-sm capitalize aria-pressed:border-accent"
                      onClick={() => setCaptureMode(mode)}>{mode}</button>
                  ))}
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    Save as
                    <select value={captureTag || "task"} onChange={(event) => setCaptureTag(event.target.value as CaptureTag)}
                      className="min-h-11 rounded-lg border border-line px-2 text-base">
                      <option value="task">Task</option>
                      <option value="note">Note</option>
                      <option value="idea">Idea</option>
                      <option value="quote">Quote</option>
                    </select>
                  </label>
                </div>
              </details>
            </div>
            <footer className="shrink-0 border-t border-line bg-surface px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
              {captureError && <p role="alert" className="mb-2 text-sm text-area-coral">{captureError}</p>}
              <button type="submit" disabled={capturing || recording || !captureText.trim()}
                className="min-h-11 w-full rounded-xl bg-button px-4 text-sm font-semibold text-white disabled:opacity-50">
                {capturing ? "Saving…" : captureTag === "note" || captureTag === "quote" ? "Save to Notes" : captureDate ? "Schedule" : "Save to Inbox"}
              </button>
            </footer>
          </form>
        </dialog>
      )}

      {toast && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#0B2436] px-4 py-2 text-xs font-medium text-white shadow-xl md:bottom-6">
          ✓ {toast}
        </div>
      )}

      <AskHelmDrawer open={askOpen} initialPrompt={askPrompt} onClose={() => setAskOpen(false)} />
    </>
  );
}
