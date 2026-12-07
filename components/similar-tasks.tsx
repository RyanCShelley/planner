"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { HelmMark } from "@/components/brand/helm-logo";
import { buttonClass } from "@/components/ui/button";
import { fmtLen } from "@/lib/blocks";
import { chunkTasks, mergedEstimate, mergeTasks, type SimilarGroup } from "@/lib/merge";
import type { Item } from "@/lib/types";

const quote = (t: string) => `“${t}”`;

/**
 * One thing Helm noticed: the same task twice (merge, with an editable merged title) or related steps
 * (chunk, with an editable chunk name). Ryan can take it, switch it to the other kind, or dismiss it.
 * The first task in the group is the one a merge keeps.
 */
export function SimilarCard({ group, items, onDone }: { group: SimilarGroup; items: Item[]; onDone: () => void }) {
  const [kind, setKind] = useState(group.kind);
  const [mergeTitle, setMergeTitle] = useState(group.kind === "merge" ? group.title : items[0]?.title ?? "");
  const [chunkName, setChunkName] = useState(group.kind === "chunk" ? group.title : items.find((i) => i.chunk)?.chunk ?? "");
  const [busy, setBusy] = useState(false);
  const est = mergedEstimate(items);
  const merge = kind === "merge";
  const value = merge ? mergeTitle : chunkName;

  async function take() {
    if (busy || !value.trim() || items.length < 2) return;
    setBusy(true);
    const ok = merge ? await mergeTasks(items[0], items.slice(1), mergeTitle) : await chunkTasks(items, chunkName);
    setBusy(false);
    if (ok) onDone();
  }

  return (
    <div data-testid="similar-card" className="rounded-[var(--radius-card)] border border-primary/30 bg-primary-soft p-3.5 text-navy">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-primary-hover">
          <HelmMark className="h-3.5 w-auto" />
          {merge ? "Looks like the same task · merge?" : "Related · chunk them?"}
        </p>
        <button type="button" disabled={busy} onClick={() => setKind(merge ? "chunk" : "merge")}
          className="-my-1 shrink-0 rounded-md px-1.5 py-1 text-xs font-medium text-button hover:bg-white/60">
          {merge ? "Chunk instead" : "Merge instead"}
        </button>
      </div>
      <div className="mt-2 flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <ul className="min-w-0 space-y-0.5 lg:max-w-[38%] lg:flex-1 text-[13px] leading-snug">
          {items.map((i) => <li key={i.id} className="break-words">{quote(i.title)}</li>)}
        </ul>
        <ArrowRight aria-hidden="true" className="hidden size-4 shrink-0 text-muted lg:block" />
        <label className="flex min-w-0 items-center lg:flex-[1.6] gap-2 rounded-[var(--radius-control)] border border-line bg-white px-2.5 py-1.5 focus-within:border-primary">
          <span className="sr-only">{merge ? "Merged title" : "Chunk name"}</span>
          {!merge && <span aria-hidden="true" className="text-xs font-medium text-muted">Chunk</span>}
          <input value={value} maxLength={merge ? 500 : 80} disabled={busy}
            onChange={(e) => (merge ? setMergeTitle : setChunkName)(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void take()}
            className="min-w-0 flex-1 bg-transparent text-base font-semibold outline-none md:text-sm" />
          {merge && est ? <span className="shrink-0 text-xs text-muted">{fmtLen(est)}</span> : null}
        </label>
        <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
          <button type="button" disabled={busy} onClick={onDone} className={buttonClass("secondary", "sm")}>
            {group.kind === "merge" && merge ? "Not the same" : "Skip"}
          </button>
          <button type="button" disabled={busy || !value.trim()} onClick={() => void take()} className={buttonClass("primary", "sm")}>
            {merge ? "Merge" : "Chunk"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Names a merge or a chunk for tasks Ryan picked himself. Merge offers each task's title as a starting
 * point; Chunk offers the chunks already in use.
 */
export function NameDialog({ mode, items, chunks, onClose }: {
  mode: "merge" | "chunk" | null;
  items: Item[];
  chunks: string[];
  onClose: (done: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (mode && !dialog.open) {
      setText(mode === "merge" ? items[0]?.title ?? "" : items.find((i) => i.chunk)?.chunk ?? "");
      dialog.showModal();
    }
    if (!mode && dialog.open) dialog.close();
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const est = mergedEstimate(items);
  const picks = mode === "merge" ? [...new Set(items.map((i) => i.title))] : chunks;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    const ok = mode === "merge" ? await mergeTasks(items[0], items.slice(1), text) : await chunkTasks(items, text);
    setBusy(false);
    if (ok) onClose(true);
  }

  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(false); }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-[var(--radius-card)] border border-line bg-white p-0 text-text shadow-xl backdrop:bg-navy/30">
      {mode && (
        <form onSubmit={save} className="space-y-4 p-5">
          <div>
            <h2 id={id} className="text-lg font-semibold text-navy">{mode === "merge" ? `Merge ${items.length} tasks` : `Chunk ${items.length} tasks`}</h2>
            <p className="mt-1 text-[13px] text-muted">
              {mode === "merge"
                ? `Helm keeps one task and removes the others. Notes are combined, links and attachments carry over${est ? `, and the time adds up to ${fmtLen(est)}` : ""}.`
                : "They stay separate tasks, grouped under one name so you can batch them."}
            </p>
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">{mode === "merge" ? "Title" : "Chunk name"}</span>
            <input autoFocus value={text} maxLength={mode === "merge" ? 500 : 80} onChange={(e) => setText(e.target.value)}
              className="min-h-11 w-full rounded-[var(--radius-control)] border border-line px-3 text-base text-navy focus:border-primary focus:outline-none" />
          </label>
          {picks.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs text-muted">{mode === "merge" ? "Or start from:" : "Chunks in use:"}</p>
              <div className="flex flex-wrap gap-1.5">
                {picks.map((p) => (
                  <button key={p} type="button" onClick={() => setText(p)}
                    className="max-w-full truncate rounded-full border border-line px-3 py-1 text-xs text-navy hover:bg-surface-muted">{p}</button>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => onClose(false)} className={buttonClass("secondary", "md")}>Cancel</button>
            <button type="submit" disabled={busy || !text.trim()} className={buttonClass("primary", "md")}>{mode === "merge" ? "Merge" : "Chunk"}</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
