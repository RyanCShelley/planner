"use client";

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

export function HelmHeader() {
  const [askOpen, setAskOpen] = useState(false);
  const [askPrompt, setAskPrompt] = useState<string>("");
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureMode, setCaptureMode] = useState<CaptureMode>("text");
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
      await mutate(db().from("items").insert(lines.map((title) => ({ title }))));
      setCaptureText("");
      setCaptureOpen(false);
      flashToast(lines.length === 1 ? "Saved to Inbox" : `Saved ${lines.length} items to Inbox`);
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
      <div className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-[#E4E7E5] bg-white px-5 md:justify-end md:px-6">
        <div className="flex items-center gap-2 font-semibold text-[#0B2436] md:hidden">
          <HelmMark className="h-6 w-9 text-[#0B2436]" />
          <span className="text-lg tracking-tight">Helm</span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setSetupOpen((v) => !v)}
            className="inline-flex h-9 items-center rounded-full border border-[#E4E7E5] bg-[#F8F8F6] px-3.5 text-xs font-medium text-[#0B2436] transition hover:bg-[#F3F6F5]"
          >
            Sync &amp; Alerts
          </button>
          <button
            onClick={() => {
              setAskPrompt("");
              setAskOpen(true);
            }}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-[#0B2436] px-3.5 text-xs font-medium text-white transition hover:bg-[#173C50]"
          >
            <HelmMark className="h-5 w-7 text-white" />
            <span>Ask Helm</span>
            <span className="rounded bg-[#B69B6C] px-1 py-0.5 text-[10px] font-bold italic text-[#0B2436]">AI</span>
          </button>
          <button
            onClick={() => {
              setCaptureMode("text");
              setCaptureOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1F4D45] px-4 text-xs font-medium text-white transition hover:bg-[#286459]"
          >
            <span>+ Capture</span>
            <span className="hidden rounded bg-white/15 px-1.5 py-0.5 text-[10px] text-white/90 sm:inline">⌘K</span>
          </button>
        </div>

        {setupOpen && (
          <div className="absolute right-5 top-full z-40 mt-2 w-72 rounded-xl border border-[#E4E7E5] bg-white p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#64716D]">Connections</span>
              <button onClick={() => setSetupOpen(false)} className="text-xs text-[#64716D] hover:text-[#0B2436]">
                ✕
              </button>
            </div>
            <div className="space-y-2">
              <button
                onClick={connectGoogleCalendar}
                className="w-full rounded-lg border border-[#E4E7E5] bg-[#F8F8F6] px-3 py-2 text-left text-xs font-medium text-[#0B2436] hover:border-[#1F4D45]"
              >
                Connect Google Calendar
              </button>
              <button
                onClick={handleEnablePush}
                className="w-full rounded-lg bg-[#1F4D45] px-3 py-2 text-left text-xs font-medium text-white hover:bg-[#286459]"
              >
                Enable Phone &amp; Desktop Notifications
              </button>
              {statusMsg && <p className="pt-1 text-xs text-[#64716D]">{statusMsg}</p>}
            </div>
          </div>
        )}
      </div>

      {captureOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-[#0B2436]/40 p-4 backdrop-blur-[1px]"
          onClick={() => setCaptureOpen(false)}
        >
          <form
            onSubmit={saveCapture}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E4E7E5] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7E5] bg-[#F8F8F6] px-5 py-3">
              <span className="text-sm font-semibold text-[#0B2436]">Quick Capture</span>
              <div className="inline-flex rounded-full border border-[#E4E7E5] bg-white p-0.5 text-xs">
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
                    className={`rounded-full px-3 py-1 font-medium transition ${
                      captureMode === m ? "bg-[#0B2436] text-white" : "text-[#64716D] hover:text-[#0B2436]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5">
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
                    className={`grid size-14 place-items-center rounded-full text-xl text-white transition ${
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
                        ? `Listening… 0:${String(recordSecs).padStart(2, "0")} · Click to stop`
                        : "Click mic to start recording"}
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
            </div>

            <div className="flex items-center justify-between border-t border-[#E4E7E5] bg-[#F8F8F6] px-5 py-3">
              <span className="text-xs text-[#64716D]">Goes to Inbox · Enter to save</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCaptureOpen(false)}
                  className="rounded-lg border border-[#E4E7E5] bg-white px-3.5 py-1.5 text-xs font-medium text-[#252825]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={capturing || !captureText.trim()}
                  className="rounded-lg bg-[#1F4D45] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                >
                  {capturing ? "Saving…" : "Save to Inbox ↵"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#0B2436] px-4 py-2 text-xs font-medium text-white shadow-xl">
          ✓ {toast}
        </div>
      )}

      <AskHelmDrawer open={askOpen} initialPrompt={askPrompt} onClose={() => setAskOpen(false)} />
    </>
  );
}
