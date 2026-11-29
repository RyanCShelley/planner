"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AskHelmDrawer } from "./ask-helm-drawer";
import { HelmMark } from "./helm-mark";
import { OPEN_ASK_HELM, OPEN_CAPTURE, db, mutate } from "@/lib/data";
import {
  connectGoogleCalendar,
  enablePushNotifications,
  extractImageList,
  sendTestNotification,
  transcribeAudio,
} from "@/lib/integrations";

type CaptureMode = "text" | "voice" | "photo";
type CaptureTag = "" | "task" | "note" | "idea" | "quote";

export function HelmHeader() {
  const [askOpen, setAskOpen] = useState(false);
  const [askPrompt, setAskPrompt] = useState<string>("");
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureMode, setCaptureMode] = useState<CaptureMode>("text");
  const [captureTag, setCaptureTag] = useState<CaptureTag>("");
  const [captureText, setCaptureText] = useState("");
  const [capturing, setCapturing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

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

  async function handleEnablePush() {
    setStatusMsg("Enabling notifications…");
    const ok = await enablePushNotifications();
    if (ok) {
      const res = await sendTestNotification().catch(() => null);
      setStatusMsg(res ? `Notifications enabled (${res.devices} device${res.devices === 1 ? "" : "s"}).` : "Notifications enabled.");
    } else {
      setStatusMsg(null);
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
        const body = lines.length > 1 ? `<p>${lines.slice(1).join("</p><p>")}</p>` : `<p>${lines[0]}</p>`;
        await mutate(db().from("notes").insert({ title, body, kind: captureTag }));
        flashToast(captureTag === "quote" ? "Saved quote to Notes" : "Saved to Notes");
      } else {
        await mutate(db().from("items").insert(lines.map((title) => ({ title }))));
        flashToast(lines.length === 1 ? "Saved to Inbox" : `Saved ${lines.length} items to Inbox`);
      }
      setCaptureText("");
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
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        if (!blob.size) return;
        setCapturing(true);
        try {
          const text = await transcribeAudio(blob);
          if (text.trim()) {
            setCaptureText((prev) => (prev ? `${prev}\n${text.trim()}` : text.trim()));
            setCaptureMode("text");
          }
        } finally {
          setCapturing(false);
        }
      };
      recorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCapturing(true);
    try {
      const lines = await extractImageList(file);
      if (lines.length) {
        setCaptureText((prev) => (prev ? `${prev}\n${lines.join("\n")}` : lines.join("\n")));
        setCaptureMode("text");
      }
    } finally {
      setCapturing(false);
      e.target.value = "";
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
            <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-[#B69B6C]" />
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
            className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0B2436] px-3.5 text-xs font-medium text-white transition hover:bg-[#173C50] md:h-9 md:gap-2"
          >
            <HelmMark className="h-4 w-6 text-white md:h-5 md:w-7" />
            <span>Ask Helm</span>
            <span className="rounded bg-[#B69B6C] px-1 py-0.5 text-[10px] font-bold italic text-[#0B2436]">AI</span>
          </button>

          {/* Desktop + Capture Pill (Removed from mobile header; mobile uses floating FAB) */}
          <button
            type="button"
            onClick={() => {
              setCaptureMode("text");
              setCaptureTag("");
              setCaptureOpen(true);
            }}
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
              {statusMsg && <p className="pt-1 text-xs text-[#64716D]">{statusMsg}</p>}
            </div>
          </div>
        )}
      </header>

      {/* Quick Capture: Bottom Sheet on Mobile, Centered Modal on Desktop */}
      {captureOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B2436]/40 backdrop-blur-[1px] md:items-center md:p-4"
          onClick={() => setCaptureOpen(false)}
        >
          <form
            onSubmit={saveCapture}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-t-2xl border border-[#E4E7E5] bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl md:rounded-2xl md:pb-0"
          >
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[#DCD5C3] md:hidden" />
            <div className="flex items-center justify-between gap-2 border-b border-[#E4E7E5] bg-white px-5 py-3 md:bg-[#F8F8F6]">
              <span className="text-sm font-semibold text-[#0B2436]">Quick Capture</span>
              <div className="inline-flex rounded-full border border-[#E4E7E5] bg-[#F8F8F6] p-0.5 text-xs md:bg-white">
                {(
                  [
                    ["text", "Text"],
                    ["voice", "🎤 Voice"],
                    ["photo", "📷 Photo"],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCaptureMode(m)}
                    className={`rounded-full px-3 py-1.5 font-medium whitespace-nowrap transition ${
                      captureMode === m ? "bg-[#0B2436] text-white" : "text-[#64716D] hover:text-[#0B2436]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 p-4 md:p-5">
              {captureMode === "text" && (
                <textarea
                  value={captureText}
                  onChange={(e) => setCaptureText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      saveCapture();
                    }
                  }}
                  rows={4}
                  autoFocus
                  placeholder="What's on your mind? Saved straight to Inbox…"
                  className="w-full resize-none rounded-xl border border-[#E4E7E5] bg-[#FAFAF8] p-3.5 text-sm leading-relaxed text-[#252825] outline-none focus:border-[#1F4D45] focus:bg-white"
                />
              )}

              {captureMode === "voice" && (
                <div className="flex flex-col items-center gap-4 py-6">
                  <button
                    type="button"
                    onClick={toggleVoiceRecord}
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
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#DCD5C3] bg-[#FAFAF8] px-6 py-10 text-center transition hover:border-[#1F4D45]">
                  <span className="text-2xl">📷</span>
                  <span className="text-sm font-medium text-[#0B2436]">
                    {capturing ? "Reading list from photo…" : "Snap or upload a handwritten list"}
                  </span>
                  <span className="text-xs text-[#64716D]">Each line becomes an Inbox item</span>
                  <input type="file" accept="image/*" capture="environment" onChange={handlePhotoUpload} className="hidden" />
                </label>
              )}

              {/* Optional Classification Chips (never required) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-medium text-[#64716D]">Optional:</span>
                {(
                  [
                    ["task", "Task"],
                    ["note", "Note"],
                    ["idea", "Idea"],
                    ["quote", "Quote"],
                  ] as const
                ).map(([tag, label]) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setCaptureTag(captureTag === tag ? "" : tag)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      captureTag === tag
                        ? "border-[#1F4D45] bg-[#EAF1EF] text-[#1F4D45]"
                        : "border-[#E4E7E5] bg-[#FAFAF8] text-[#64716D] hover:text-[#0B2436]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[#E4E7E5] bg-[#F8F8F6] px-4 py-3 md:px-5">
              <span className="hidden text-xs text-[#64716D] sm:inline">Goes to Inbox · Enter to save</span>
              <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
                <button
                  type="button"
                  onClick={() => setCaptureOpen(false)}
                  className="min-h-[44px] rounded-xl border border-[#E4E7E5] bg-white px-4 text-xs font-medium text-[#252825] md:min-h-0 md:rounded-lg md:py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={capturing || !captureText.trim()}
                  className="min-h-[44px] flex-1 rounded-xl bg-[#1F4D45] px-4 text-xs font-medium text-white disabled:opacity-40 sm:flex-none md:min-h-0 md:rounded-lg md:py-1.5"
                >
                  {capturing ? "Saving…" : captureTag === "note" || captureTag === "quote" ? "Save to Notes ↵" : "Save to Inbox ↵"}
                </button>
              </div>
            </div>
          </form>
        </div>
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
