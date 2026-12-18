"use client";

// Tasks page groups (Ryan, 2026-12-16, docs/helm-redesign): Today's top 3 pinned on top, then a flat list under
// clean headers for each batch, project and Unbatched. Batches are day-to-day groupings; projects are longer work.

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Pencil, Plus, Sparkles, Star } from "lucide-react";
import { ItemList } from "./item-row";
import { completeItem, deleteBatch, saveBatch, unpick } from "@/lib/data";
import { dayLabel, today } from "@/lib/dates";
import { windowLabel } from "@/lib/when";
import type { ListGroup } from "@/lib/tasks-view";
import type { Area, Item, TaskBatch } from "@/lib/types";

export type Tag = { label: string; color: string };

const NAVY = "#0B2436";

/** Today's top 3: numbered slots with check-off, its batch or project, due day and Unpin; open slots invite a pin. */
export function TopThree({ picks, tagOf, onOpen, compact = false }: {
  picks: Item[]; tagOf: (i: Item) => Tag | null; onOpen: (i: Item) => void; compact?: boolean;
}) {
  const t = today();
  return (
    <section aria-label="Today's top 3" className="space-y-2 rounded-[var(--radius-panel)] border border-[#B8D4F4] bg-primary-soft/60 p-3 md:p-4">
      <div className="flex items-center gap-2">
        <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
          <Star className="size-3.5 fill-current" aria-hidden="true" />Today&apos;s top 3
        </h2>
        <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-primary">{picks.length} of 3</span>
        <span className="ml-auto text-[11px] text-muted">Do these first</span>
      </div>
      <ol className="space-y-2">
        {[0, 1, 2].map((n) => {
          const item = picks[n];
          if (!item) return (
            <li key={n} className="flex items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-line-strong bg-white/60 px-3 py-2.5 text-xs text-muted">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface-muted text-[11px] font-bold text-muted">{n + 1}</span>
              <span>{compact ? <>Open slot. Tap <b>☆ Top 3</b> on a task to pin it.</> : <>Open slot. Hover any task below and click <b>☆ Top 3</b> to pin it here.</>}</span>
            </li>
          );
          const tag = tagOf(item);
          const late = item.due_date && item.due_date < t;
          return (
            <li key={item.id} className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-[#D4E4F7] bg-white px-3 py-2.5 md:items-center">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-bold text-white md:mt-0">
                <span className="sr-only">Today&apos;s top 3, number </span>{n + 1}
              </span>
              <input type="checkbox" checked={false} onChange={() => void completeItem(item.id)} aria-label={`Mark ${item.title} complete`}
                className="mt-0.5 size-[19px] shrink-0 cursor-pointer appearance-none rounded-full border-[1.5px] border-line-strong bg-white hover:border-primary hover:bg-primary-soft md:mt-0" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:flex-wrap md:items-center md:gap-x-3">
                <button type="button" onClick={() => onOpen(item)} className="min-w-0 text-left text-sm font-semibold text-navy hover:underline">{item.title}</button>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                  {tag && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 font-medium text-muted">
                      <span aria-hidden="true" className="size-1.5 rounded-full" style={{ backgroundColor: tag.color }} />{tag.label}
                    </span>
                  )}
                  {item.due_date && (
                    <span className={`text-xs font-medium ${late ? "text-danger" : "text-primary"}`}>
                      {item.due_window ? windowLabel(item.due_window, item.due_date) : item.due_date === t ? "Due today" : `Due ${dayLabel(item.due_date)}`}
                    </span>
                  )}
                </span>
              </div>
              <button type="button" onClick={() => void unpick(item)} aria-label={`Unpin ${item.title} from Today's top 3`}
                className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold text-muted hover:bg-surface-muted hover:text-danger">
                {compact ? <span aria-hidden="true">✕</span> : "Unpin"}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The flat list under collapsible headers: batches, projects (with their parts), Unbatched. */
export function TaskGroupList({ groups, areas, ranks, onOpen, activeId, onTop3, onAutoBatch, onEditBatch, onAddTo, addHint, batches, empty }: {
  groups: ListGroup[]; areas: Area[]; ranks: Map<string, number>; onOpen: (i: Item) => void; activeId?: string | null;
  onTop3: (i: Item) => void; onAutoBatch: () => void; onEditBatch: (b: TaskBatch) => void; batches: TaskBatch[]; empty: string;
  /** Adds a task straight into a batch (Ryan 2026-12-18); addHint says which day it lands on in this view. */
  onAddTo?: (batchId: string, title: string) => Promise<boolean>; addHint?: string;
}) {
  const [folded, setFolded] = useState<Set<string>>(new Set());
  if (!groups.length) return <p className="px-1 py-6 text-center text-sm text-muted">{empty}</p>;
  return (
    <div className="space-y-5">
      {groups.map((g) => {
        const open = !folded.has(g.key);
        const batch = g.kind === "batch" ? batches.find((b) => `b:${b.id}` === g.key) : undefined;
        const area = g.kind === "area" ? areas.find((a) => `a:${a.id}` === g.key) : undefined;
        const dot = g.color ?? (g.kind === "project" ? NAVY : area ? `var(--area-${area.color})` : "var(--muted)");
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
                <ItemList items={part.items} areas={areas} onOpen={onOpen} activeId={activeId} ranks={ranks} inGroup={g.kind === "project"} onTop3={onTop3} flat />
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
export const BATCH_COLORS = ["#009E91", "#8063BC", "#E0A800", "#2474C6", "#B42332", "#00786F", "#526575", "#0B2436"];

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

export function NewBatchButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-soft">
      <Plus className="size-3.5" aria-hidden="true" />New batch
    </button>
  );
}
