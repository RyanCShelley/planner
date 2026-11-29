"use client";

import { useEffect, useState } from "react";
import { ERROR, goalWeekProgress, ITEM_COMPLETED, undoItemCompletion, type GoalProgress } from "@/lib/data";

// More segments than this would be too thin to read; the bar becomes a plain fill instead.
const MAX_SEGMENTS = 10;

type Completed = { id: string; progress?: GoalProgress | null };

// Shows write/read errors briefly so nothing fails silently, and what a completion added up to.
export function Toast() {
  const [completed, setCompleted] = useState<Completed | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let completedTimer: ReturnType<typeof setTimeout>;
    const onComplete = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      setCompleted({ id });
      clearTimeout(completedTimer);
      completedTimer = setTimeout(() => setCompleted(null), 7000);
      goalWeekProgress(id).then(
        (progress) => setCompleted((current) => (current?.id === id ? { id, progress } : current)),
        () => setCompleted((current) => (current?.id === id ? { id, progress: null } : current)),
      );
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
  if (!msg && completed) {
    const { progress } = completed;
    return (
      <div role="status" className="fixed inset-x-4 bottom-36 z-[60] mx-auto flex max-w-sm items-center justify-between gap-2 rounded-xl bg-text px-4 py-2 text-sm text-bg shadow-lg md:bottom-6">
        <div className="min-w-0 flex-1">
          <p className="font-medium">Task completed</p>
          {progress && (
            <>
              <p className="break-words text-xs opacity-80">{progress.done} of {progress.total} actions toward {progress.goal} this week</p>
              <ProgressBar done={progress.done} total={progress.total} />
            </>
          )}
          {progress === null && <p className="text-xs opacity-80">Not linked to a goal yet</p>}
        </div>
        <button
          className="min-h-11 shrink-0 px-3 font-semibold underline"
          onClick={() => {
            setCompleted(null);
            void undoItemCompletion(completed.id);
          }}
        >Undo</button>
      </div>
    );
  }
  return (
    <div role="alert" className="fixed inset-x-4 bottom-20 z-[60] mx-auto max-w-md rounded-xl border border-area-coral/50 bg-surface px-4 py-3 text-sm shadow-lg md:bottom-6">
      <span className="text-area-coral">Something went wrong:</span> {msg}
    </div>
  );
}

function ProgressBar({ done, total }: { done: number; total: number }) {
  const segments = total <= MAX_SEGMENTS;
  return (
    <div aria-hidden="true" className="mt-1.5 flex h-1.5 gap-0.5">
      {segments
        ? Array.from({ length: total }, (_, index) => (
          <span key={index} className={`flex-1 rounded-full ${index < done ? "bg-accent" : "bg-bg/30"}`} />
        ))
        : (
          <span className="relative flex-1 overflow-hidden rounded-full bg-bg/30">
            <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${Math.round((done / total) * 100)}%` }} />
          </span>
        )}
    </div>
  );
}
