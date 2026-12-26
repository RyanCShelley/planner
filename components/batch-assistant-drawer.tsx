"use client";

// Help me batch (Ryan, 2026-12-16; reworked 2026-12-17). Helm groups loose tasks (no batch, no project) by shared
// context: into an existing batch only when it truly fits, into a NEW batch it names when tasks form their own
// cluster, or leaves a one-off unbatched. The drawer shows the proposal grouped under batch headers, like the
// Tasks page's Sort by: Batch. Advisory: no batch is created and no task moves until he accepts a task, a group,
// or applies all. New batches are created once, deduped by name against his existing batches.

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Sparkles, X } from "lucide-react";
import { ensureBatch, setBatch, showError } from "@/lib/data";
import { api } from "@/lib/app-shell";
import { authHeaders } from "@/lib/integrations";
import { BATCH_COLORS } from "./task-groups";
import { HELM_BUSY, HelmWorkingLabel } from "./ui/helm-working";
import type { Item, TaskBatch } from "@/lib/types";

type Suggestion = { taskId: string; suggestedBatchId: string | null; suggestedNewBatch: string | null; reason: string };
/** A task's pick: "b:<batch id>", "n:<new batch name>", or "u" (leave unbatched). */
type Pick = string;
const MAX = 60; // BATCH_ASSIGN_MAX in api/index.py
const UNBATCHED = "u";
const LOOSE = "#526575";
const NEW_COLORS = ["#2474C6", "#5B93C7", "#E0A800", "#34526E", "#7A8DA0"];

/** A darker shade of a batch color for text on its own tint (amber text on a light tint is unreadable). */
function ink(hex: string) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const d = (v: number) => Math.round(v * 0.62).toString(16).padStart(2, "0");
  return `#${d(n >> 16)}${d((n >> 8) & 255)}${d(n & 255)}`;
}
const tint = (hex: string, a = "1A") => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}${a}` : "#EEF2F6");

async function suggest(ids: string[]): Promise<Suggestion[]> {
  const res = await fetch(api("/api/ai/batch-assign"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ ids: ids.slice(0, MAX) }),
  });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { detail?: string }).detail ?? "Helm couldn't batch these. Try again.");
  return ((await res.json()) as { suggestions?: Suggestion[] }).suggestions ?? [];
}

const pickOf = (s: Suggestion): Pick =>
  s.suggestedBatchId ? `b:${s.suggestedBatchId}` : s.suggestedNewBatch ? `n:${s.suggestedNewBatch}` : UNBATCHED;

type Group = { key: Pick; name: string; subtitle: string; color: string; isNew: boolean; items: Item[] };

export function BatchAssistantDrawer({ unbatched, batches, onClose }: { unbatched: Item[]; batches: TaskBatch[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<"working" | "ready" | "failed">("working");
  const [error, setError] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [choice, setChoice] = useState<Record<string, Pick>>({});
  const [proposed, setProposed] = useState<string[]>([]); // new batch names Helm proposed
  const [saving, setSaving] = useState(false);
  const [folded, setFolded] = useState<Set<Pick>>(new Set());
  // New batches made in this drawer, so a second Accept for the same cluster reuses it before the list reloads.
  const made = useRef(new Map<string, string>());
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
      setChoice((c) => ({ ...Object.fromEntries(out.map((s) => [s.taskId, pickOf(s)])), ...c }));
      setProposed([...new Set(out.map((s) => s.suggestedNewBatch).filter((n): n is string => !!n))]);
      setState("ready");
    } catch (e) {
      setError((e as Error).message);
      setState("failed");
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void ask(); }, []);

  const pickFor = (i: Item): Pick => choice[i.id] ?? UNBATCHED;
  // Proposed new batches take the mock's colors in order (Ocean, Indigo, Sunlight, Teal, Slate), kept on create.
  const newColor = useMemo(() => new Map(proposed.map((n, k) => [n, NEW_COLORS[k % NEW_COLORS.length]])), [proposed]);
  // Groups follow each task's current pick, so changing a dropdown moves the task live. Like his mock: Helm's
  // new clusters first, then existing batches, then what Helm left loose.
  const groups = useMemo<Group[]>(() => {
    const fresh: Group[] = proposed.map((n) => ({ key: `n:${n}`, name: n, subtitle: "", color: newColor.get(n)!, isNew: true, items: [] }));
    const old: Group[] = batches.map((b) => ({ key: `b:${b.id}`, name: b.name, subtitle: b.subtitle ?? "", color: b.color, isNew: false, items: [] }));
    const un: Group = { key: UNBATCHED, name: "Unbatched", subtitle: "", color: LOOSE, isNew: false, items: [] };
    const all = [...fresh, ...old];
    for (const i of left) (all.find((g) => g.key === pickFor(i)) ?? un).items.push(i);
    return [...all.filter((g) => g.items.length), ...(un.items.length ? [un] : [])];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batches, proposed, newColor, left.map((i) => i.id + pickFor(i)).join()]);

  const ready = left.filter((i) => pickFor(i) !== UNBATCHED);

  async function resolve(pick: Pick): Promise<string | null> {
    if (pick.startsWith("b:")) return pick.slice(2);
    const name = pick.slice(2);
    const key = name.trim().toLowerCase();
    if (made.current.has(key)) return made.current.get(key)!;
    const id = await ensureBatch(name, batches, BATCH_COLORS, newColor.get(name));
    if (id) made.current.set(key, id);
    return id;
  }

  async function apply(list: Item[], closeAfter = false) {
    const todo = list.filter((i) => pickFor(i) !== UNBATCHED);
    if (saving || !todo.length) return;
    setSaving(true);
    try {
      const byPick = new Map<Pick, string[]>();
      for (const i of todo) byPick.set(pickFor(i), [...(byPick.get(pickFor(i)) ?? []), i.id]);
      for (const [pick, taskIds] of byPick) {
        const batchId = await resolve(pick);
        if (!batchId || !(await setBatch(taskIds, batchId))) return;
      }
      if (closeAfter) onClose();
    } catch {
      showError("Couldn't save those batches. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const options = (
    <>
      {proposed.length > 0 && <optgroup label="Proposed new batches">
        {proposed.map((n) => <option key={n} value={`n:${n}`}>+ New: {n}</option>)}
      </optgroup>}
      {batches.length > 0 && <optgroup label="Existing batches">
        {batches.map((b) => <option key={b.id} value={`b:${b.id}`}>{b.name}{b.subtitle ? ` (${b.subtitle})` : ""}</option>)}
      </optgroup>}
      <option value={UNBATCHED}>Leave unbatched</option>
    </>
  );
  const fold = (k: Pick) => setFolded((f) => { const n = new Set(f); if (n.has(k)) n.delete(k); else n.add(k); return n; });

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
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {!left.length ? (
            <div className="space-y-1 rounded-[var(--radius-card)] border border-line bg-success-bg/60 p-5 text-center">
              <p className="text-sm font-bold">Every task is batched.</p>
              <p className="text-xs text-muted">New loose tasks will show up here to batch.</p>
            </div>
          ) : (<>
            <p role="status" className="rounded-[var(--radius-card)] bg-primary-soft px-3.5 py-2.5 text-xs">
              {state === "working" ? <span className="font-semibold text-primary"><HelmWorkingLabel label={`Helm is grouping ${left.length} ${left.length === 1 ? "task" : "tasks"}…`} /></span>
                : state === "failed" ? <span className="text-danger">{error} <button type="button" onClick={() => void ask()} className="font-semibold underline">Try again</button></span>
                : <><b className="text-primary">Helm grouped {left.length} loose {left.length === 1 ? "task" : "tasks"}</b> into existing batches, <b>{proposed.length} new {proposed.length === 1 ? "cluster" : "clusters"}</b>, and unbatched.</>}
            </p>
            {state !== "working" && groups.map((g) => {
              const loose = g.key === UNBATCHED;
              const open = !folded.has(g.key);
              return (
              <section key={g.key} aria-label={g.name} className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-white" style={{ borderLeft: `4px solid ${g.color}` }}>
                <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2.5" style={{ background: tint(g.color) }}>
                  <button type="button" onClick={() => fold(g.key)} aria-expanded={open} className="flex min-w-0 items-center gap-2 text-left">
                    {open ? <ChevronDown className="size-3.5 shrink-0" style={{ color: ink(g.color) }} aria-hidden="true" /> : <ChevronRight className="size-3.5 shrink-0" style={{ color: ink(g.color) }} aria-hidden="true" />}
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: g.color }} aria-hidden="true" />
                    <h3 className="truncate text-[13px] font-bold">{g.name}{g.subtitle ? ` (${g.subtitle})` : ""}</h3>
                    {g.isNew && <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-bold" style={{ color: ink(g.color) }}>New</span>}
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold" style={{ color: ink(g.color) }}>{g.items.length}</span>
                  </button>
                  {loose ? <span className="shrink-0 text-[11px] font-medium text-muted">Left loose</span> : (
                    <button type="button" disabled={saving} onClick={() => void apply(g.items)} aria-label={`Accept group ${g.name}`}
                      className="shrink-0 rounded-[var(--radius-control)] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50" style={{ background: ink(g.color) }}>
                      Accept group
                    </button>
                  )}
                </div>
                {open && (
                  <ul className="divide-y divide-surface-muted">
                    {g.items.map((i) => (
                      <li key={i.id} className="space-y-2 p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="break-words text-sm font-semibold leading-snug">{i.title}</p>
                            {reasons[i.id] && <p className="mt-0.5 text-xs text-muted">{reasons[i.id]}</p>}
                          </div>
                          {!loose && (
                            <button type="button" disabled={saving} onClick={() => void apply([i])} aria-label={`Accept batch for ${i.title}`}
                              className="shrink-0 rounded-[var(--radius-control)] px-2.5 py-1 text-[11px] font-bold hover:opacity-85 disabled:opacity-50" style={{ background: tint(g.color, "1F"), color: ink(g.color) }}>
                              Accept
                            </button>
                          )}
                        </div>
                        <label className="flex items-center gap-2 text-xs">
                          <span className="shrink-0 text-muted">Move to</span>
                          <select value={pickFor(i)} onChange={(e) => setChoice((c) => ({ ...c, [i.id]: e.target.value }))} aria-label={`Batch for ${i.title}`}
                            className="h-8 min-w-0 flex-1 rounded-[var(--radius-control)] border border-line bg-white px-2 text-xs font-semibold text-navy">
                            {options}
                          </select>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              );
            })}
          </>)}
        </div>
        {left.length > 0 && (
          <footer className="border-t border-line px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <button type="button" disabled={!ready.length || saving || state === "working"} onClick={() => void apply(ready, true)}
              className={`h-10 w-full rounded-[var(--radius-control)] bg-primary text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50 ${saving ? HELM_BUSY : ""}`}>
              Apply all ({ready.length})
            </button>
            <p className="mt-1.5 text-center text-[11px] text-muted">New batches are only saved when you accept a group or apply.</p>
          </footer>
        )}
      </div>
    </dialog>
  );
}
