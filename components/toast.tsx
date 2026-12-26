"use client";

import { useEffect, useRef, useState } from "react";
import { ERROR, goalWeekProgress, ITEM_COMPLETED, undoItemCompletion, type GoalProgress } from "@/lib/data";
import { ACTION_TOAST, type ActionToast } from "@/lib/task-moves";

// More segments than this would be too thin to read; the bar becomes a plain fill instead.
const MAX_SEGMENTS = 10;

type Completed = { id: string; progress?: GoalProgress | null };

// Shows write/read errors briefly so nothing fails silently, and what a completion added up to.
export function Toast() {
  const [completed, setCompleted] = useState<Completed | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // A move or delete with Undo. Closing it (timeout, replaced, or leaving the page) runs its onExpire.
  const [action, setAction] = useState<ActionToast | null>(null);
  const [choosing, setChoosing] = useState(false);
  const actionRef = useRef<ActionToast | null>(null);
  const actionTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function closeAction(undo = false) {
    const current = actionRef.current;
    actionRef.current = null;
    clearTimeout(actionTimer.current);
    setAction(null);
    setChoosing(false);
    if (undo) current?.undo?.();
    current?.onExpire?.();
  }
  useEffect(() => {
    const onAction = (event: Event) => {
      closeAction();
      const next = (event as CustomEvent<ActionToast>).detail;
      actionRef.current = next;
      setAction(next);
      setCompleted(null);
      actionTimer.current = setTimeout(() => closeAction(), 6000);
    };
    const onLeave = () => closeAction();
    window.addEventListener(ACTION_TOAST, onAction);
    window.addEventListener("pagehide", onLeave);
    return () => {
      window.removeEventListener(ACTION_TOAST, onAction);
      window.removeEventListener("pagehide", onLeave);
      closeAction();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let completedTimer: ReturnType<typeof setTimeout>;
    const onComplete = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      closeAction();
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
  if (!msg && action && choosing && action.choices) {
    const choices = action.choices;
    return (
      <div role="group" aria-label="Change area" className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-sm rounded-xl bg-text px-4 py-3 text-sm text-bg shadow-lg md:bottom-6">
        <p className="mb-2 font-medium">Move it to</p>
        <div className="flex flex-wrap gap-2">
          {choices.map((choice) => (
            <button key={choice.label} type="button" className="min-h-9 rounded-lg bg-bg/15 px-3 font-medium hover:bg-bg/25"
              onClick={() => { choice.pick(); closeAction(); }}>{choice.label}</button>
          ))}
        </div>
      </div>
    );
  }
  if (!msg && action) {
    return (
      <div role="status" className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-sm items-center justify-between gap-2 rounded-xl bg-text px-4 py-2 text-sm text-bg shadow-lg md:bottom-6">
        <p className="min-w-0 flex-1 break-words font-medium">{action.message}</p>
        {action.choices && <button className="min-h-11 shrink-0 px-3 font-semibold underline"
          onClick={() => { clearTimeout(actionTimer.current); setChoosing(true); }}>Change</button>}
        {action.undo && <button className="min-h-11 shrink-0 px-3 font-semibold underline" onClick={() => closeAction(true)}>{action.actionLabel ?? "Undo"}</button>}
      </div>
    );
  }
  if (!msg && !completed) return null;
  if (!msg && completed) {
    const { progress } = completed;
    return (
      <div role="status" className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-sm items-center justify-between gap-2 rounded-xl bg-text px-4 py-2 text-sm text-bg shadow-lg md:bottom-6">
        <div className="min-w-0 flex-1">
          <p className="font-medium">Task completed</p>
          {progress && (
            <>
              <p className="break-words text-xs opacity-80">{progress.done} of {progress.total} actions toward {progress.goal} this week</p>
              <ProgressBar done={progress.done} total={progress.total} />
            </>
          )}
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
    <div role="alert" className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-md rounded-xl border border-danger/50 bg-surface px-4 py-3 text-sm shadow-lg md:bottom-6">
      <span className="font-semibold text-danger">Something went wrong:</span> {msg}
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
