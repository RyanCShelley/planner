"use client";

import { useEffect, useRef, useState } from "react";
import { askHelm, transcribeAudio } from "@/lib/integrations";
import { HelmSmallMark } from "./brand/helm-logo";
import { HelmWorkingLabel } from "./ui/helm-working";

type Message = { role: "user" | "assistant"; text: string };

export function AskHelmDrawer({
  open,
  initialPrompt,
  onClose,
}: {
  open: boolean;
  initialPrompt?: string;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && initialPrompt) {
      setInput(initialPrompt);
    }
  }, [open, initialPrompt]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, loading]);

  if (!open) return null;

  async function sendQuestion(q: string) {
    const clean = q.trim();
    if (!clean || loading) return;
    setMessages((m) => [...m, { role: "user", text: clean }]);
    setInput("");
    setLoading(true);
    try {
      const answer = await askHelm(clean);
      setMessages((m) => [...m, { role: "assistant", text: answer }]);
    } catch (err) {
      const detail = err instanceof Error && err.message ? err.message : "Unable to reach Helm AI right now.";
      setMessages((m) => [...m, { role: "assistant", text: detail }]);
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    await sendQuestion(input);
  }

  async function toggleVoice() {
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
        setTranscribing(true);
        try {
          const text = await transcribeAudio(blob);
          if (text.trim()) {
            await sendQuestion(text.trim());
          }
        } catch (err) {
          const detail = err instanceof Error && err.message ? err.message : "Voice transcription failed.";
          setMessages((m) => [...m, { role: "assistant", text: detail }]);
        } finally {
          setTranscribing(false);
        }
      };
      recorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[var(--navy)]/35" onClick={onClose}>
      <aside
        className="flex h-dvh w-full flex-col bg-white shadow-2xl md:max-w-md md:border-l md:border-[var(--line)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--line)] bg-[var(--surface-muted)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] md:px-5 md:pt-3.5">
          <div className="flex items-center gap-2 font-semibold text-[var(--navy)]">
            <HelmSmallMark className="h-5 w-auto" />
            <span>Ask Helm</span>
            <span className="rounded bg-[var(--sun-strong)] px-1.5 py-0.5 text-[10px] font-bold italic text-[var(--navy)]">AI</span>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Ask Helm"
            className="grid size-10 place-items-center rounded-full border border-[var(--line)] bg-white text-xs text-[var(--muted)] hover:text-[var(--navy)] md:size-8 md:rounded-md"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-sm">
          {messages.length === 0 && (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 leading-relaxed text-[var(--muted)]">
              Type or tap 🎤 to speak to Helm over your notes, quotes, projects, or schedule. Helm answers questions and suggests next steps without editing or scheduling anything without your approval.
            </div>
          )}
          {messages.map((m, i) => (
            <div
              key={i}
              className={`whitespace-pre-wrap rounded-xl px-3.5 py-2.5 leading-relaxed ${
                m.role === "user"
                  ? "ml-8 bg-[var(--primary)] text-white"
                  : "mr-6 border border-[var(--line)] bg-[var(--surface-muted)] text-[var(--text)]"
              }`}
            >
              {m.text}
            </div>
          ))}
          {transcribing && <div role="status" className="text-xs text-[var(--muted)]"><HelmWorkingLabel label="Transcribing voice…" /></div>}
          {loading && <div role="status" className="text-xs text-[var(--muted)]"><HelmWorkingLabel label="Helm is thinking…" /></div>}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={onSubmit}
          className="flex shrink-0 items-center gap-2 border-t border-[var(--line)] bg-[var(--surface)] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        >
          <button
            type="button"
            onClick={toggleVoice}
            disabled={loading || transcribing}
            title={recording ? "Stop & send" : "Speak to Helm"}
            aria-label={recording ? "Stop recording" : "Speak to Helm"}
            className={`grid size-11 shrink-0 place-items-center rounded-xl border text-base transition md:size-9 md:rounded-lg md:text-sm ${
              recording
                ? "animate-pulse border-[var(--danger)] bg-[var(--danger-bg)] text-[var(--danger)]"
                : "border-[var(--line)] bg-white text-[var(--navy)] hover:bg-[var(--primary-soft)]"
            }`}
          >
            {recording ? "■" : "🎤"}
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={recording ? "Listening… tap ■ to send" : "Ask or speak to Helm…"}
            className="min-h-[44px] flex-1 rounded-xl border border-[var(--line)] bg-white px-3.5 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)] md:min-h-0 md:rounded-lg"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="min-h-[44px] rounded-xl bg-[var(--primary)] px-4 text-sm font-medium text-white disabled:opacity-40 md:min-h-0 md:rounded-lg md:py-2"
          >
            Send
          </button>
        </form>
      </aside>
    </div>
  );
}
