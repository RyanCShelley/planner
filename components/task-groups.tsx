"use client";

// Tasks by batch and project (Ryan, 2026-12-16): a flat list under clean headers for each batch, project and
// Unbatched. Batches are day-to-day groupings; projects are longer work.

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Pencil, Plus, Sparkles } from "lucide-react";
import { ItemList } from "./item-row";
import { deleteBatch, saveBatch } from "@/lib/data";
import type { ListGroup } from "@/lib/tasks-view";
import type { Area, Item, TaskBatch } from "@/lib/types";

const NAVY = "#0B2436";

/** The flat list under collapsible headers: batches, projects (with their parts), Unbatched. */
export function TaskGroupList({ groups, areas, onOpen, activeId, tagOf, onAutoBatch, onEditBatch, onAddTo, addHint, batches }: {
  groups: ListGroup[]; areas: Area[]; onOpen: (i: Item) => void; activeId?: string | null;
  tagOf: (i: Item) => string | null; onAutoBatch: () => void; onEditBatch: (b: TaskBatch) => void; batches: TaskBatch[];
  /** Adds a task straight into a batch (Ryan 2026-12-18); addHint says which day it lands on in this view. */
  onAddTo?: (batchId: string, title: string) => Promise<boolean>; addHint?: string;
}) {
  const [folded, setFolded] = useState<Set<string>>(new Set());
  return (
    <div className="space-y-5">
      {groups.map((g) => {
        const open = !folded.has(g.key);
        const batch = g.kind === "batch" ? batches.find((b) => `b:${b.id}` === g.key) : undefined;
        const dot = g.color ?? (g.kind === "project" ? NAVY : "var(--muted)");
        return (
          <section key={g.key} aria-label={g.name}>
            <div className="group/h flex flex-wrap items-center gap-2 border-b border-surface-muted pb-1.5">
              <button type="button" aria-expanded={open} aria-label={`${open ? "Fold" : "Unfold"} ${g.name}`}
                onClick={() => setFolded((s) => { const n = new Set(s); if (open) n.add(g.key); else n.delete(g.key); return n; })}
                className="grid size-7 place-items-center rounded text-muted hover:bg-surface-muted hover:text-navy">
                {open ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
              </button>
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: dot }} />
              <h2 className="text-sm font-bold text-navy">
                {g.project ? <a href={`/projects/${g.project.id}`} className="hover:underline">{g.name}</a> : g.name}
              </h2>
              {g.subtitle && <span className="text-xs text-muted">{g.subtitle}</span>}
              <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-muted">{g.count}</span>
              {batch && (
                <button type="button" onClick={() => onEditBatch(batch)} aria-label={`Edit batch ${batch.name}`}
                  className="grid size-7 place-items-center rounded text-muted opacity-0 hover:bg-surface-muted hover:text-navy focus-visible:opacity-100 group-hover/h:opacity-100 max-md:opacity-100">
                  <Pencil className="size-3.5" aria-hidden="true" />
                </button>
              )}
              {g.kind === "unbatched" && (
                <button type="button" onClick={onAutoBatch}
                  className="ml-auto inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-[#DCEBFA]">
                  <Sparkles className="size-3" aria-hidden="true" />Auto-batch these {g.count}
                </button>
              )}
            </div>
            {open && g.parts.map((part) => (
              <div key={part.name || "-"} className="pl-1 md:pl-6">
                {part.label && <h3 className="px-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-muted">{part.label}</h3>}
                <ItemList items={part.items} areas={areas} onOpen={onOpen} activeId={activeId} tagOf={tagOf} flat />
              </div>
            ))}
            {open && batch && onAddTo && <AddToBatch batch={batch} hint={addHint} onAdd={onAddTo} />}
          </section>
        );
      })}
    </div>
  );
}

/** "+ Add task" under a batch: type, Enter, and it lands in that batch; stays open to add several (Teamwork-style). */
function AddToBatch({ batch, hint, onAdd }: { batch: TaskBatch; hint?: string; onAdd: (batchId: string, title: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t || busy) return;
    setBusy(true);
    const ok = await onAdd(batch.id, t);
    setBusy(false);
    if (ok) setTitle("");
  }
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} aria-label={`Add task to ${batch.name}`}
      className="ml-1 mt-1 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-muted hover:bg-surface-muted hover:text-primary md:ml-7">
      <Plus className="size-3.5" aria-hidden="true" />Add task
    </button>
  );
  return (
    <form onSubmit={submit} className="ml-1 mt-1.5 flex flex-wrap items-center gap-2 md:ml-7">
      <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} aria-label={`New task in ${batch.name}`}
        placeholder={`Add to ${batch.name}…`} onKeyDown={(e) => { if (e.key === "Escape") { setTitle(""); setOpen(false); } }}
        className="h-9 min-w-0 flex-1 rounded-[var(--radius-control)] border border-line bg-white px-3 text-base text-navy outline-none placeholder:text-muted focus:border-primary md:text-sm" />
      <button type="submit" disabled={!title.trim() || busy}
        className="h-9 rounded-[var(--radius-control)] bg-primary px-3 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50">Add</button>
      <button type="button" onClick={() => { setTitle(""); setOpen(false); }} className="h-9 px-2 text-[13px] font-medium text-muted hover:text-navy">Done</button>
      {hint && <span className="basis-full text-[11px] text-muted">{hint}</span>}
    </form>
  );
}

/** Helm's palette for batches (Atlantic Navigator plus the area colors). */
export const BATCH_COLORS = ["#2474C6", "#5B93C7", "#E0A800", "#34526E", "#5AA7E8", "#755700", "#7A8DA0", "#0B2436"];

/** Add or edit a batch: name, a short subtitle, a color; an existing one can be removed (its tasks become unbatched). */
export function BatchEditor({ batch, nextSort, onClose }: { batch: TaskBatch | "new"; nextSort: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const editing = batch !== "new" ? batch : null;
  const [name, setName] = useState(editing?.name ?? "");
  const [subtitle, setSubtitle] = useState(editing?.subtitle ?? "");
  const [color, setColor] = useState(editing?.color ?? BATCH_COLORS[0]);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const ok = await saveBatch({ ...(editing ? { id: editing.id } : { sort_order: nextSort }), name: name.trim(), subtitle: subtitle.trim() || null, color });
    if (ok) onClose();
  }
  const input = "h-10 w-full rounded-[var(--radius-control)] border border-line bg-white px-3 text-sm text-navy outline-none focus:border-primary";
  return (
    <dialog ref={ref} aria-label={editing ? `Edit batch ${editing.name}` : "New batch"} onCancel={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto w-[min(92vw,24rem)] rounded-[var(--radius-panel)] bg-white p-0 text-navy backdrop:bg-[var(--navy)]/40">
      <form onSubmit={save} className="space-y-3 p-5">
        <h2 className="text-base font-semibold">{editing ? "Edit batch" : "New batch"}</h2>
        <label className="block text-xs font-medium text-muted">Name
          <input autoFocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className={`mt-1 ${input}`} />
        </label>
        <label className="block text-xs font-medium text-muted">Subtitle (optional)
          <input value={subtitle} maxLength={60} placeholder="e.g. Husband · Father" onChange={(e) => setSubtitle(e.target.value)} className={`mt-1 ${input}`} />
        </label>
        <div role="group" aria-label="Color" className="flex flex-wrap gap-2">
          {BATCH_COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={color === c} onClick={() => setColor(c)}
              className={`size-7 rounded-full ring-offset-2 ${color === c ? "ring-2 ring-navy" : ""}`} style={{ backgroundColor: c }} />
          ))}
        </div>
        {confirm && editing && (
          <p className="rounded-[var(--radius-control)] bg-danger-bg px-3 py-2 text-xs text-danger">
            Remove {editing.name}? Its tasks stay, unbatched.
            <button type="button" onClick={async () => { if (await deleteBatch(editing.id)) onClose(); }} className="ml-2 font-bold underline">Remove</button>
          </p>
        )}
        <div className="flex items-center gap-2 pt-1">
          {editing && !confirm && <button type="button" onClick={() => setConfirm(true)} className="text-xs font-semibold text-danger hover:underline">Remove batch</button>}
          <button type="button" onClick={onClose} className="ml-auto h-9 rounded-[var(--radius-control)] px-3 text-sm font-medium text-muted hover:bg-surface-muted">Cancel</button>
          <button type="submit" disabled={!name.trim()} className="h-9 rounded-[var(--radius-control)] bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50">Save</button>
        </div>
      </form>
    </dialog>
  );
}
