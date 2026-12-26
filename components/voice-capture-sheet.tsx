"use client";

// Voice capture sheet (Part 3, C4 — Figma frames 11 & 12):
// Listening -> Transcribe & Clean -> Review transcript (with Show original) -> Send to Helm.
// Nothing ever sends until the person explicitly taps "Send to Helm".

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Mic, Square, X } from "lucide-react";
import { cleanDictation } from "@/lib/integrations";
import { useUnfinished } from "@/lib/unfinished";
import { useVoice } from "@/lib/use-voice";
import { VoiceProblem } from "./mic-button";
import { HelmWorkingLabel } from "./ui/helm-working";

const BARS = [6, 8, 12, 10, 18, 28, 38, 22, 42, 30, 48, 36, 26, 40, 18, 24, 14, 10, 8, 6];

const fmtSecs = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function VoiceCaptureSheet({
  open,
  onClose,
  onSend,
}: {
  open: boolean;
  onClose: () => void;
  onSend: (text: string, originalTranscript: string) => void;
}) {
  const [raw, setRaw] = useState("");
  const [clean, setClean] = useState("");
  const [draft, setDraft] = useState("");
  const [showingOriginal, setShowingOriginal] = useState(false);
  const [review, setReview] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const opened = useRef(0);

  const voice = useVoice({
    place: "ask",
    active: open,
    onText: async (transcript) => {
      const mine = opened.current;
      setRaw(transcript);
      const cleanedLines = await cleanDictation(transcript);
      if (mine !== opened.current) return false; // Closed while it was being tidied: he never saw the words.
      const cleanedText = cleanedLines?.length ? cleanedLines.join("\n").trim() : transcript;
      setClean(cleanedText);
      setDraft(cleanedText);
      setShowingOriginal(false);
      setReview(true);
    },
  });
  const { secs } = voice;
  const phase = review ? "review" : voice.state === "working" ? "processing" : voice.message ? "error" : "listening";
  useUnfinished(open);

  function startRecording() {
    setRaw("");
    setClean("");
    setDraft("");
    setShowingOriginal(false);
    setReview(false);
    void voice.start();
  }

  // Opening starts listening, unless an earlier recording is still waiting here: that one is offered first.
  useEffect(() => {
    if (!open) return;
    const mine = ++opened.current;
    setReview(false);
    void voice.load().then((waiting) => {
      if (mine === opened.current && !waiting.length) startRecording();
    });
    return () => {
      opened.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (phase === "review") {
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [phase]);

  /** Cancel throws the recording away; Close, after something went wrong, keeps it. */
  function cancel() {
    if (phase !== "error") voice.cancel();
    onClose();
  }

  function toggleOriginal() {
    if (showingOriginal) {
      setDraft(clean || raw);
      setShowingOriginal(false);
    } else {
      setDraft(raw);
      setShowingOriginal(true);
    }
  }

  function handleSend() {
    const text = draft.trim();
    if (!text) return;
    onSend(text, raw || text);
    onClose();
  }

  if (!open) return null;

  const hasDiff = !!raw && !!clean && raw.trim() !== clean.trim();

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-navy/35 md:items-center md:p-4"
      onClick={() => {
        // A stray tap beside the sheet must never throw a recording away.
        if (phase === "error") onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={phase === "review" ? "Review transcript" : "Voice capture"}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-[26px] border-t border-line bg-white px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_40px_rgba(16,35,55,0.16)] md:rounded-3xl md:border md:pb-5"
      >
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-line-strong/60 md:hidden" aria-hidden="true" />

        {phase === "listening" && (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[22px] font-bold leading-7 tracking-[-0.02em] text-navy">{voice.state === "recording" ? "Listening…" : "Starting the microphone…"}</h2>
                <p className="mt-1 text-[13px] text-muted">Speak naturally. Nothing sends until you review it.</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-bg px-3 py-1.5 text-xs font-semibold tabular-nums text-navy">
                <span className="size-2 animate-pulse rounded-full bg-danger" aria-hidden="true" />
                {fmtSecs(secs)}
              </span>
            </div>

            <div className="relative flex h-24 items-center justify-center" aria-hidden="true">
              <div className="absolute size-20 rounded-full bg-primary-soft" />
              <div className="relative flex items-center gap-[5px]">
                {BARS.map((h, i) => (
                  <span
                    key={i}
                    className="w-[3px] rounded-full bg-primary transition-all duration-300"
                    style={{
                      height: `${Math.max(4, h * (0.65 + 0.35 * Math.sin(secs * 2 + i)))}px`,
                      opacity: i < 4 || i > BARS.length - 5 ? 0.35 : 0.9,
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={cancel}
                className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary-soft px-4 text-sm font-semibold text-navy hover:bg-[#D8EAFC]"
              >
                <X className="size-4" aria-hidden="true" />
                Cancel
              </button>
              <button
                type="button"
                onClick={voice.stop}
                disabled={voice.state !== "recording"}
                className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
              >
                <Square className="size-3.5 fill-current" aria-hidden="true" />
                Stop recording
              </button>
            </div>
          </div>
        )}

        {phase === "processing" && (
          <div className="space-y-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-navy">Writing it down…</h2>
              <span className="rounded-full bg-bg px-3 py-1 text-xs font-semibold tabular-nums text-muted">
                {fmtSecs(secs)}
              </span>
            </div>
            <div className="py-4" role="status">
              <HelmWorkingLabel label="Transcribing and cleaning up your words…" />
            </div>
            <button
              type="button"
              onClick={cancel}
              className="flex h-11 w-full items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-navy hover:bg-[#D8EAFC]"
            >
              Cancel
            </button>
          </div>
        )}

        {phase === "review" && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[22px] font-bold leading-7 tracking-[-0.02em] text-navy">Review transcript</h2>
                <p className="mt-1 text-[13px] text-muted">Edit it before sending to Helm.</p>
              </div>
              <button
                type="button"
                onClick={cancel}
                aria-label="Close without sending"
                className="-mr-1 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-muted hover:text-navy"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-2xl border border-line bg-bg p-3.5 focus-within:border-primary">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-primary">
                  {showingOriginal ? "Original transcript" : "Transcript"}
                </span>
                {hasDiff && (
                  <button
                    type="button"
                    onClick={toggleOriginal}
                    className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-primary shadow-xs hover:bg-primary-soft"
                  >
                    {showingOriginal ? "Show cleaned" : "Show original"}
                  </button>
                )}
              </div>
              <textarea
                ref={textareaRef}
                aria-label="Voice transcript"
                rows={3}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="w-full resize-none bg-transparent text-base leading-relaxed text-navy outline-none focus-visible:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={startRecording}
                className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary-soft px-4 text-sm font-semibold text-navy hover:bg-[#D8EAFC]"
              >
                <Mic className="size-4" aria-hidden="true" />
                Record again
              </button>
              <button
                type="button"
                disabled={!draft.trim()}
                onClick={handleSend}
                className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-40"
              >
                <ArrowUp className="size-4" strokeWidth={2.5} aria-hidden="true" />
                Send to Helm
              </button>
            </div>
          </div>
        )}

        {phase === "error" && (
          <div className="space-y-4 py-2">
            <h2 className="text-lg font-bold text-navy">Voice capture</h2>
            <VoiceProblem voice={voice} />
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={cancel}
                className="flex h-11 items-center justify-center rounded-full bg-surface-muted text-sm font-semibold text-navy"
              >
                Close
              </button>
              <button
                type="button"
                onClick={startRecording}
                className="flex h-11 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-white hover:bg-primary-hover"
              >
                <Mic className="size-4" aria-hidden="true" />
                {voice.waiting ? "Record new" : "Try again"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
