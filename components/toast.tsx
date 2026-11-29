"use client";

import { useEffect, useState } from "react";
import { ERROR, ITEM_COMPLETED, undoItemCompletion } from "@/lib/data";

// Shows write/read errors briefly so nothing fails silently.
export function Toast() {
  const [completed, setCompleted] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let completedTimer: ReturnType<typeof setTimeout>;
    const onComplete = (event: Event) => {
      setCompleted((event as CustomEvent<string>).detail);
      clearTimeout(completedTimer);
      completedTimer = setTimeout(() => setCompleted(null), 6000);
    };
    let t: ReturnType<typeof setTimeout>;
    const on = (e: Event) => {
      setMsg((e as CustomEvent<string>).detail);
      clearTimeout(t);
      t = setTimeout(() => setMsg(null), 6000);
    };
    window.addEventListener(ERROR, on);
    window.addEventListener(ITEM_COMPLETED, onComplete);
    return () => {
      window.removeEventListener(ERROR, on);
      window.removeEventListener(ITEM_COMPLETED, onComplete);
      clearTimeout(t);
      clearTimeout(completedTimer);
    };
  }, []);
  if (!msg && !completed) return null;
  if (!msg && completed) return (
    <div role="status" className="fixed inset-x-4 bottom-36 z-[60] mx-auto flex max-w-xs items-center justify-between rounded-xl bg-text px-4 text-sm text-white shadow-lg md:bottom-6">
      Task completed
      <button
        className="min-h-11 px-3 font-semibold underline"
        onClick={() => {
          setCompleted(null);
          void undoItemCompletion(completed);
        }}
      >Undo</button>
    </div>
  );
  return (
    <div role="alert" className="fixed inset-x-4 bottom-20 z-[60] mx-auto max-w-md rounded-xl border border-area-coral/50 bg-surface px-4 py-3 text-sm shadow-lg md:bottom-6">
      <span className="text-area-coral">Something went wrong:</span> {msg}
    </div>
  );
}
