"use client";

import { Mic, Square } from "lucide-react";
import { useRef, useState } from "react";
import { HelmWheel } from "@/components/ui/helm-working";
import { transcribeAudio } from "@/lib/integrations";

/** Dictate into one field: tap to record, tap to stop; the words are added to the end of the field. */
export function MicButton({ label, onText, size = "size-8" }: { label: string; onText: (text: string) => void; size?: string }) {
  const [state, setState] = useState<"idle" | "recording" | "working">("idle");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  async function toggle() {
    setError(null);
    if (state === "recording") return rec.current?.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: r.mimeType || chunks.current[0]?.type });
        if (!blob.size) return setState("idle");
        setState("working");
        try {
          const text = (await transcribeAudio(blob)).trim();
          if (text) onText(text);
          else setError("Nothing was heard.");
        } catch {
          setError("Couldn't transcribe. Try again.");
        } finally {
          setState("idle");
        }
      };
      rec.current = r;
      r.start();
      setState("recording");
    } catch {
      setError("Microphone unavailable.");
    }
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <button type="button" onClick={() => void toggle()} disabled={state === "working"}
        aria-label={state === "recording" ? `Stop dictating ${label}` : `Dictate ${label}`}
        className={`grid ${size} place-items-center rounded-full border ${state === "recording" ? "border-danger bg-danger-bg text-danger" : "border-line bg-white text-primary hover:bg-primary-soft"}`}>
        {state === "recording" ? <Square className="size-3.5 fill-current" aria-hidden="true" />
          : state === "working" ? <HelmWheel className="size-4" /> : <Mic className="size-4" aria-hidden="true" />}
      </button>
      {error && <span role="status" className="text-xs text-danger">{error}</span>}
    </span>
  );
}
