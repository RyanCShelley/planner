"use client";

// Help me batch (Ryan, 2026-12-16, docs/helm-redesign): Helm suggests a batch for each loose task (no batch, no
// project), with a short reason. He can change any suggestion, accept one at a time, or apply them all. Nothing
// is saved until he accepts.

import { useEffect, useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { setBatch, showError } from "@/lib/data";
import { authHeaders } from "@/lib/integrations";
import { HELM_BUSY, HelmWorkingLabel } from "./ui/helm-working";
import type { Item, TaskBatch } from "@/lib/types";

type Suggestion = { taskId: string; suggestedBatchId: string; reason: string };
const MAX = 60; // BATCH_ASSIGN_MAX in api/index.py

async function suggest(ids: string[]): Promise<Suggestion[]> {
  const res = await fetch("/api/ai/batch-assign", {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ ids: ids.slice(0, MAX) }),
  });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { detail?: string }).detail ?? "Helm couldn't batch these. Try again.");
  return ((await res.json()) as { suggestions?: Suggestion[] }).suggestions ?? [];
}

export function BatchAssistantDrawer({ unbatched, batches, onClose }: { unbatched: Item[]; batches: TaskBatch[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<"working" | "ready" | "failed">("working");
  const [error, setError] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // The tasks to batch are the ones loose when the drawer opened; each leaves the list once it is batched.
  const [ids] = useState(() => unbatched.slice(0, MAX).map((i) => i.id));
  const left = ids.map((id) => unbatched.find((i) => i.id === id)).filter((i): i is Item => !!i);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);

  const ask = async () => {
    if (!ids.length) return setState("ready");
    setState("working");
    try {
      const out = await suggest(ids);
      setReasons(Object.fromEntries(out.map((s) => [s.taskId, s.reason])));
      setChoice((c) => ({ ...Object.fromEntries(out.map((s) => [s.taskId, s.suggestedBatchId])), ...c }));
      setState("ready");
    } catch (e) {
      setError((e as Error).message);
      setState("failed");
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void ask(); }, []);

  const ready = left.filter((i) => choice[i.id]);
  async function apply(list: Item[]) {
    if (saving || !list.length) return;
    setSaving(true);
    try {
      const byBatch = new Map<string, string[]>();
      for (const i of list) byBatch.set(choice[i.id], [...(byBatch.get(choice[i.id]) ?? []), i.id]);
      for (const [batchId, taskIds] of byBatch) if (!(await setBatch(taskIds, batchId))) return;
      if (list.length === left.length) onClose();
    } catch {
      showError("Couldn't save those batches. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={ref} aria-label="Help me batch" onCancel={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-md bg-white p-0 text-navy shadow-[-12px_0_32px_rgba(11,36,54,0.14)] backdrop:bg-[var(--navy)]/30">
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-2 border-b border-line px-5 py-4">
          <Sparkles className="size-4 text-primary" aria-hidden="true" />
          <h2 className="text-base font-semibold">Help me batch</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid size-9 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-surface-muted hover:text-navy">
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {!left.length ? (
            <div className="space-y-1 rounded-[var(--radius-card)] border border-line bg-success-bg/60 p-5 text-center">
              <p className="text-sm font-bold">Every task is batched.</p>
              <p className="text-xs text-muted">New loose tasks will show up here to batch.</p>
            </div>
          ) : (<>
            <p role="status" className="rounded-[var(--radius-card)] bg-primary-soft px-3.5 py-2.5 text-xs">
              {state === "working" ? <span className="font-semibold text-primary"><HelmWorkingLabel label={`Helm is batching ${left.length} ${left.length === 1 ? "task" : "tasks"}…`} /></span>
                : state === "failed" ? <span className="text-danger">{error} <button type="button" onClick={() => void ask()} className="font-semibold underline">Try again</button></span>
                : <><b className="text-primary">Helm found {left.length} unbatched {left.length === 1 ? "task" : "tasks"}.</b> Check the batches below, or apply them all.</>}
            </p>
            <ul className="space-y-2.5">
              {left.map((i) => (
                <li key={i.id} className="space-y-2 rounded-[var(--radius-card)] border border-line bg-white p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold">{i.title}</p>
                      {reasons[i.id] && <p className="text-[11px] text-muted">{reasons[i.id]}</p>}
                    </div>
                    <button type="button" disabled={!choice[i.id] || saving} onClick={() => void apply([i])} aria-label={`Accept batch for ${i.title}`}
                      className="shrink-0 rounded-[var(--radius-control)] bg-primary-soft px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary hover:text-white disabled:opacity-50">
                      Accept
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <span className="text-muted">Move to</span>
                    <select value={choice[i.id] ?? ""} onChange={(e) => setChoice((c) => ({ ...c, [i.id]: e.target.value }))} aria-label={`Batch for ${i.title}`}
                      className="h-8 flex-1 rounded-[var(--radius-control)] border border-line bg-white px-2 text-xs font-semibold text-navy">
                      <option value="" disabled>Choose a batch</option>
                      {batches.map((b) => <option key={b.id} value={b.id}>{b.name}{b.subtitle ? ` (${b.subtitle})` : ""}</option>)}
                    </select>
                  </label>
                </li>
              ))}
            </ul>
          </>)}
        </div>
        {left.length > 0 && (
          <footer className="border-t border-line px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <button type="button" disabled={!ready.length || saving || state === "working"} onClick={() => void apply(ready)}
              className={`h-10 w-full rounded-[var(--radius-control)] bg-primary text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50 ${saving ? HELM_BUSY : ""}`}>
              Apply all ({ready.length})
            </button>
          </footer>
        )}
      </div>
    </dialog>
  );
}
