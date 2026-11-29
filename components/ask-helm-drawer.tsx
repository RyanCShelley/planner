"use client";

import { useEffect, useRef, useState } from "react";
import { askHelm, transcribeAudio } from "@/lib/integrations";
import { HelmMark } from "./helm-mark";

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
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0B2436]/35" onClick={onClose}>
      <aside
        className="flex h-dvh w-full flex-col bg-white shadow-2xl md:max-w-md md:border-l md:border-[#E4E7E5]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#E4E7E5] bg-[#F8F8F6] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] md:px-5 md:pt-3.5">
          <div className="flex items-center gap-2 font-semibold text-[#0B2436]">
            <HelmMark className="h-5 w-7 text-[#0B2436]" />
            <span>Ask Helm</span>
            <span className="rounded bg-[#B69B6C] px-1.5 py-0.5 text-[10px] font-bold italic text-[#0B2436]">AI</span>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Ask Helm"
            className="grid size-10 place-items-center rounded-full border border-[#E4E7E5] bg-white text-xs text-[#64716D] hover:text-[#0B2436] md:size-8 md:rounded-md"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-sm">
          {messages.length === 0 && (
            <div className="rounded-xl border border-[#E4E7E5] bg-[#FAFAF8] p-4 leading-relaxed text-[#64716D]">
              Type or tap 🎤 to speak to Helm over your notes, quotes, projects, or schedule. Helm answers questions and suggests next steps without editing or scheduling anything without your approval.
            </div>
          )}
          {messages.map((m, i) => (
            <div
              key={i}
              className={`whitespace-pre-wrap rounded-xl px-3.5 py-2.5 leading-relaxed ${
                m.role === "user"
                  ? "ml-8 bg-[#1F4D45] text-white"
                  : "mr-6 border border-[#E4E7E5] bg-[#F8F8F6] text-[#252825]"
              }`}
            >
              {m.text}
            </div>
          ))}
          {transcribing && <div className="text-xs text-[#64716D]">Transcribing voice…</div>}
          {loading && <div className="text-xs text-[#64716D]">Thinking…</div>}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={onSubmit}
          className="flex shrink-0 items-center gap-2 border-t border-[#E4E7E5] bg-[#FAFAF8] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        >
          <button
            type="button"
            onClick={toggleVoice}
            disabled={loading || transcribing}
            title={recording ? "Stop & send" : "Speak to Helm"}
            aria-label={recording ? "Stop recording" : "Speak to Helm"}
            className={`grid size-11 shrink-0 place-items-center rounded-xl border text-base transition md:size-9 md:rounded-lg md:text-sm ${
              recording
                ? "animate-pulse border-[#B4422D] bg-[#FCF2EF] text-[#B4422D]"
                : "border-[#E4E7E5] bg-white text-[#0B2436] hover:bg-[#F3F6F5]"
            }`}
          >
            {recording ? "■" : "🎤"}
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={recording ? "Listening… tap ■ to send" : "Ask or speak to Helm…"}
            className="min-h-[44px] flex-1 rounded-xl border border-[#E4E7E5] bg-white px-3.5 py-2 text-sm text-[#252825] outline-none focus:border-[#1F4D45] md:min-h-0 md:rounded-lg"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="min-h-[44px] rounded-xl bg-[#1F4D45] px-4 text-sm font-medium text-white disabled:opacity-40 md:min-h-0 md:rounded-lg md:py-2"
          >
            Send
          </button>
        </form>
      </aside>
    </div>
  );
}
