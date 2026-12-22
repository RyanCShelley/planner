"use client";

// Ask Helm (Ryan's design, 2026-12-22): one bar to type, speak, or add a task or photo, and the chat above it.
// Speaking fills the box; nothing is sent until he taps Send.

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Camera, ListPlus, Mic, Plus, Square } from "lucide-react";
import { openAskHelm, openCapture } from "@/lib/data";
import { sendToHelm, setChatInput, useHelmChat } from "@/lib/helm-chat";
import { transcribeAudio } from "@/lib/integrations";
import { HelmCompass } from "./brand/helm-compass";
import { HelmWorkingLabel } from "./ui/helm-working";

type Voice = "idle" | "recording" | "transcribing";

/** Records, transcribes, and hands the words over. It never sends them. */
function useVoice(onText: (text: string) => void) {
  const [voice, setVoice] = useState<Voice>("idle");
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  useEffect(() => () => { if (recorder.current?.state === "recording") recorder.current.stop(); }, []);

  async function toggle() {
    if (voice === "recording") return recorder.current?.stop();
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: mr.mimeType || chunks[0]?.type });
        if (!blob.size) return setVoice("idle");
        setVoice("transcribing");
        try {
          const text = (await transcribeAudio(blob)).trim();
          if (text) onText(text);
          else setError("Nothing was heard. Try again.");
        } catch {
          setError("Couldn't transcribe that. Try again, or type it.");
        } finally {
          setVoice("idle");
        }
      };
      recorder.current = mr;
      mr.start();
      setVoice("recording");
    } catch {
      setVoice("idle");
      setError("Microphone unavailable. Allow microphone access for Helm, or type instead.");
    }
  }
  return { voice, error, toggle };
}

/** The bar: plus (a task or a photo), the question, the microphone and Send. */
export function AskBar({ onSent, inputRef }: { onSent?: () => void; inputRef?: React.RefObject<HTMLInputElement | null> }) {
  const { input, loading } = useHelmChat();
  const latest = useRef(input);
  latest.current = input;
  const { voice, error, toggle } = useVoice((text) => setChatInput([latest.current.trim(), text].filter(Boolean).join(" ")));
  const [adding, setAdding] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!adding) return;
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setAdding(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAdding(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [adding]);
  const add = (mode: "text" | "photo") => { setAdding(false); openCapture(mode); };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || loading) return;
    void sendToHelm(input);
    onSent?.();
  }

  const menuItem = "flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-navy hover:bg-primary-soft";
  return (
    <div ref={wrap} className="relative">
      {error && <p role="alert" className="mb-1.5 rounded-xl bg-danger-bg px-3 py-2 text-xs text-danger">{error}</p>}
      {adding && (
        <div role="menu" aria-label="Add" className="absolute bottom-full left-0 mb-2 w-48 rounded-2xl border border-line bg-white p-1.5 shadow-[0_12px_32px_rgba(16,35,55,0.16)]">
          <button type="button" role="menuitem" onClick={() => add("text")} className={menuItem}><ListPlus className="size-4 text-primary" aria-hidden="true" />Add a task</button>
          <button type="button" role="menuitem" onClick={() => add("photo")} className={menuItem}><Camera className="size-4 text-primary" aria-hidden="true" />Add a photo</button>
        </div>
      )}
      <form onSubmit={submit} className="flex h-[54px] items-center gap-1 rounded-full border border-line bg-white pl-1.5 pr-2.5 shadow-[0_6px_20px_rgba(16,35,55,0.08)] focus-within:border-primary">
        <button type="button" onClick={() => setAdding((v) => !v)} aria-label="Add a task or photo" aria-haspopup="menu" aria-expanded={adding}
          className="grid size-10 shrink-0 place-items-center rounded-full text-primary hover:bg-primary-soft">
          <Plus className="size-5" aria-hidden="true" />
        </button>
        <input ref={inputRef} value={input} onChange={(e) => setChatInput(e.target.value)} aria-label="Ask Helm" autoComplete="off" enterKeyHint="send"
          placeholder={voice === "recording" ? "Listening…" : voice === "transcribing" ? "Writing it down…" : "Ask Helm…"}
          className="h-full min-w-0 flex-1 bg-transparent text-base text-navy outline-none placeholder:text-muted md:text-sm" />
        <button type="button" onClick={() => void toggle()} disabled={voice === "transcribing"} aria-label={voice === "recording" ? "Stop recording" : "Speak to Helm"}
          className={`grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-40 ${voice === "recording" ? "bg-danger-bg text-danger" : "text-muted hover:text-navy"}`}>
          {voice === "recording" ? <Square className="size-4 fill-current" aria-hidden="true" /> : <Mic className="size-5" aria-hidden="true" />}
        </button>
        <button type="submit" disabled={!input.trim() || loading} aria-label="Send"
          className="grid size-[34px] shrink-0 place-items-center rounded-full bg-primary text-white hover:bg-primary-hover disabled:opacity-40">
          <ArrowUp className="size-[18px]" strokeWidth={2.5} aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

/** Phone: the bar on every main page. Sending opens the chat. */
export function PhoneAskBar() {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-bg from-70% to-transparent px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-5 md:hidden">
      <AskBar onSent={() => openAskHelm()} />
    </div>
  );
}

export const WHATS_NEXT = "What should I do next today?";

/** The conversation with its bar underneath, filling whatever holds it. */
export function AskChat({ inputRef }: { inputRef?: React.RefObject<HTMLInputElement | null> }) {
  const { messages, loading } = useHelmChat();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length, loading]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={list} role="log" aria-label="Conversation with Helm" className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm">
        {messages.length === 0 && (
          <>
            <p className="mr-6 rounded-2xl bg-primary-soft px-4 py-3 leading-relaxed text-navy">
              Ask about your tasks, projects, notes or schedule. Helm answers and suggests; it doesn&apos;t change anything yet.
            </p>
            <button type="button" onClick={() => void sendToHelm(WHATS_NEXT)} className="h-9 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-primary hover:bg-primary-soft">
              What&apos;s next?
            </button>
          </>
        )}
        {messages.map((m, i) => (
          <p key={i} className={`w-fit max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 leading-relaxed ${
            m.role === "user" ? "ml-auto bg-primary text-white" : "bg-primary-soft text-navy"}`}>{m.text}</p>
        ))}
        {loading && <div role="status" className="text-xs text-muted"><HelmWorkingLabel label="Helm is thinking…" /></div>}
      </div>
      <div className="shrink-0 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-1"><AskBar inputRef={inputRef} /></div>
    </div>
  );
}

export function AskTitle() {
  return (
    <span className="flex items-center gap-2.5 text-[15px] font-bold text-navy">
      <span className="grid size-[29px] place-items-center rounded-full bg-primary text-white"><HelmCompass className="size-4" /></span>Ask Helm
    </span>
  );
}
