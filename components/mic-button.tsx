"use client";

import { Mic, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { HelmWheel } from "@/components/ui/helm-working";
import type { Voice } from "@/lib/use-voice";

/** Dictate into one field: tap to record, tap to stop. Pair it with <VoiceProblem> where there is room for a sentence. */
export function MicButton({ label, voice, size = "size-8" }: { label: string; voice: Voice; size?: string }) {
  const { state } = voice;
  return (
    <button type="button" onClick={voice.toggle} disabled={state === "working" || state === "starting"} aria-busy={state === "working"}
      aria-label={state === "recording" ? `Stop dictating ${label}` : `Dictate ${label}`}
      className={`grid ${size} shrink-0 place-items-center rounded-full border ${state === "recording" ? "border-danger bg-danger-bg text-danger" : "border-line bg-white text-primary hover:bg-primary-soft"}`}>
      {state === "recording" ? <Square className="size-3.5 fill-current" aria-hidden="true" />
        : state === "working" ? <HelmWheel className="size-4" /> : <Mic className="size-4" aria-hidden="true" />}
    </button>
  );
}

/** Why voice didn't work, in plain words, with the recording still there to try again. Nothing to say: draws nothing. */
export function VoiceProblem({ voice, className = "" }: { voice: Voice; className?: string }) {
  const [sure, setSure] = useState(false);
  useEffect(() => setSure(false), [voice.waiting, voice.message]);
  if (!voice.message) return null;
  const action = "min-h-11 rounded-full px-4 text-sm font-semibold";
  return (
    <div className={`rounded-2xl bg-danger-bg px-3.5 py-2.5 text-left text-danger ${className}`}>
      <p role={voice.problem ? "alert" : "status"} className="text-sm leading-snug">{voice.message}</p>
      {voice.waiting > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => void voice.retry()} className={`${action} bg-primary text-white hover:bg-primary-hover`}>Try again</button>
          <button type="button" onClick={() => (sure ? void voice.discard() : setSure(true))} className={`${action} underline underline-offset-2`}>
            {sure ? "Delete for good?" : "Delete recording"}
          </button>
        </div>
      )}
    </div>
  );
}
