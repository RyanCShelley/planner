"use client";

// Break it down (Ryan's deck, 2026-12-15): Result (define done) -> Parts -> Order -> Actions.
// Parts live in projects.chunk_order ({name, done_when, why, waits_on}); their actions carry the part name in
// items.chunk. His interview answers live in projects.brief. Helm only suggests; nothing is saved until he says so.

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { db, mutate } from "@/lib/data";
import { draftParts, interviewProject, orderParts } from "@/lib/integrations";
import type { BriefAnswer, ChunkOrder, Item, Project } from "@/lib/types";
import { HelmWheel } from "./ui/helm-working";

export type Step = "result" | "parts" | "order" | "actions";
export const STEPS: { key: Step; label: string }[] = [
  { key: "result", label: "Result" },
  { key: "parts", label: "Parts" },
  { key: "order", label: "Order" },
  { key: "actions", label: "Actions" },
];

/** The project's parts: the saved list, then any chunk names its actions carry that the list doesn't have yet. */
export function partsOf(project: Pick<Project, "chunk_order">, items: Item[]): ChunkOrder[] {
  const saved = (project.chunk_order ?? []).filter((p) => p.name);
  const known = new Set(saved.map((p) => p.name));
  const extra = [...new Set(items.map((i) => i.chunk).filter((c): c is string => !!c && !known.has(c)))];
  return [...saved, ...extra.map((name) => ({ name }))];
}

/** Which steps are done: a written result, saved parts, an approved order (every part carries a why). */
export function stepsDone(resultSet: boolean, project: Pick<Project, "chunk_order">, items: Item[]): Record<Step, boolean> {
  const saved = (project.chunk_order ?? []).filter((p) => p.name);
  const parts = saved.length > 0;
  const ordered = parts && saved.every((p) => p.why !== undefined) && partsOf(project, items).length === saved.length;
  return { result: resultSet, parts, order: ordered, actions: ordered && items.some((i) => !i.maybe) };
}

/** Where the page opens: the first step not done yet, or Actions once the plan is set. */
export function firstStep(done: Record<Step, boolean>): Step {
  if (!done.result) return "result";
  if (!done.parts) return "parts";
  if (!done.order) return "order";
  return "actions";
}

export function Stepper({ step, done, onStep }: { step: Step; done: Record<Step, boolean>; onStep: (s: Step) => void }) {
  return (
    <nav aria-label="Break it down" className="grid grid-cols-4 gap-1.5">
      {STEPS.map((s, n) => {
        const on = s.key === step;
        return (
          <button key={s.key} type="button" onClick={() => onStep(s.key)} aria-current={on ? "step" : undefined}
            className={`flex min-h-10 items-center gap-1.5 rounded-xl border bg-white px-2 text-xs font-semibold sm:gap-2 sm:px-3 sm:text-[13px] ${on ? "border-[var(--primary)] text-[var(--navy)] shadow-[0_0_0_3px_var(--primary-soft)]" : done[s.key] ? "border-[var(--line)] text-[var(--navy)]" : "border-[var(--line)] text-[var(--muted)]"}`}>
            <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] ${on ? "bg-[var(--primary)] text-white" : done[s.key] ? "bg-[var(--success)] text-white" : "bg-[var(--surface-muted)] text-[var(--navy)]"}`}>
              {done[s.key] && !on ? "✓" : n + 1}
            </span>
            {s.label}
          </button>
        );
      })}
    </nav>
  );
}

const card = "rounded-xl border border-[var(--line)] bg-white p-4 md:p-5";
const label = "text-xs font-bold uppercase tracking-wider text-[var(--navy)]";
const primary = "inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 text-xs font-semibold text-white disabled:opacity-40";
const secondary = "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-white px-3 text-xs font-semibold text-[var(--navy)] hover:border-[var(--primary)] disabled:opacity-40";
const helmBox = "rounded-xl border border-[var(--primary-soft)] bg-[var(--primary-soft)]/60 p-3 md:p-4";
const tag = "shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold";

function HelmSays({ children }: { children: React.ReactNode }) {
  return (
    <div className={helmBox}>
      <p className="mb-1.5 text-xs font-bold text-[var(--primary)]">Helm</p>
      {children}
    </div>
  );
}

/** A part while editing: `orig` is its saved name (for renames); `note` is why Helm added it. */
type Row = ChunkOrder & { orig?: string; suggested?: boolean; note?: string };

/** Step 2: Helm interviews (2-3 questions), drafts parts with a "done when" each; he edits, drops, adds. */
export function PartsStep({ project, items, onNext }: {
  project: Pick<Project, "id" | "chunk_order" | "brief">;
  items: Item[];
  /** Gets the saved parts, so the next step needn't wait for the page to reload them. */
  onNext: (saved: ChunkOrder[]) => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => partsOf(project, items).map((p) => ({ ...p, orig: p.name })));
  const [brief, setBrief] = useState<BriefAnswer[]>(project.brief ?? []);
  const [asking, setAsking] = useState(false);
  const [interviewing, setInterviewing] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newPart, setNewPart] = useState("");
  const answered = brief.some((b) => b.a.trim());

  async function interview() {
    setAsking(true);
    try {
      const qs = await interviewProject(project.id);
      setBrief(qs.map((q) => ({ q, a: brief.find((b) => b.q === q)?.a ?? "" })));
      setInterviewing(true);
    } catch { /* error shown */ }
    setAsking(false);
  }

  async function draft() {
    setDrafting(true);
    const answers = brief.filter((b) => b.a.trim()).map((b) => ({ q: b.q, a: b.a.trim() }));
    if (answers.length) await mutate(db().from("projects").update({ brief: answers }).eq("id", project.id));
    try {
      const drafts = await draftParts(project.id, answers);
      setRows((cur) => {
        const next = cur.map((r) => {
          const d = drafts.find((x) => x.name.toLowerCase() === r.name.toLowerCase());
          return d && !r.done_when ? { ...r, done_when: d.done_when } : r;
        });
        for (const d of drafts) {
          if (!next.some((r) => r.name.toLowerCase() === d.name.toLowerCase()))
            next.push({ name: d.name, done_when: d.done_when, suggested: true, note: d.why });
        }
        return next;
      });
      setInterviewing(false);
    } catch { /* error shown */ }
    setDrafting(false);
  }

  const edit = (n: number, patch: Partial<Row>) => setRows((cur) => cur.map((r, i) => (i === n ? { ...r, ...patch } : r)));
  const drop = (n: number) => setRows((cur) => cur.filter((_, i) => i !== n));
  const count = (name?: string) => (name ? items.filter((i) => i.chunk === name).length : 0);

  async function save() {
    const keep = rows.map((r) => ({ ...r, name: r.name.trim().slice(0, 80), done_when: r.done_when?.trim() || undefined })).filter((r) => r.name);
    const names = keep.map((r) => r.name.toLowerCase());
    if (new Set(names).size !== names.length) return; // the duplicate warning is showing
    setSaving(true);
    const renamed = new Map<string, string>();
    for (const r of keep) if (r.orig && r.orig !== r.name) renamed.set(r.orig, r.name);
    const removed = partsOf(project, items).map((p) => p.name).filter((n) => !keep.some((r) => r.orig === n));
    let ok = true;
    for (const [from, to] of renamed)
      ok = ok && (await mutate(db().from("items").update({ chunk: to }).eq("project_id", project.id).eq("chunk", from)));
    for (const name of removed)
      if (count(name)) ok = ok && (await mutate(db().from("items").update({ chunk: null }).eq("project_id", project.id).eq("chunk", name)));
    const kept = new Set(keep.map((r) => r.name));
    const order: ChunkOrder[] = keep.map((r) => {
      const was = (project.chunk_order ?? []).find((p) => p.name === r.orig);
      const out: ChunkOrder = { name: r.name };
      if (r.done_when) out.done_when = r.done_when;
      // A part keeps its place in an approved order only if no part was added; otherwise the order step runs again.
      if (was?.why !== undefined && keep.every((k) => k.orig)) out.why = was.why;
      const waits = (was?.waits_on ?? []).map((w) => renamed.get(w) ?? w).filter((w) => kept.has(w) && w !== r.name);
      if (waits.length) out.waits_on = waits;
      return out;
    });
    ok = ok && (await mutate(db().from("projects").update({ chunk_order: order }).eq("id", project.id)));
    setSaving(false);
    if (ok) onNext(order);
  }

  const dupes = rows.map((r) => r.name.trim().toLowerCase()).filter((n, i, all) => n && all.indexOf(n) !== i);

  return (
    <section aria-labelledby="bid-parts" className={card}>
      <h2 id="bid-parts" className={label}>
        2 · Break it into parts <span className="font-medium normal-case tracking-normal text-[var(--muted)]">· The main pieces it takes to reach the result</span>
      </h2>

      <div className="mt-3">
        {interviewing ? (
          <HelmSays>
            <p className="mb-2 text-sm text-[var(--navy)]">Before I draft parts, a few questions:</p>
            <div className="space-y-3">
              {brief.map((b, n) => (
                <label key={n} className="block text-sm font-medium text-[var(--navy)]">
                  {b.q}
                  <textarea rows={2} value={b.a} aria-label={b.q}
                    onChange={(e) => setBrief((cur) => cur.map((x, i) => (i === n ? { ...x, a: e.target.value } : x)))}
                    className="mt-1 w-full rounded-lg border border-[var(--line-strong)] bg-white px-2.5 py-2 text-base font-normal outline-none focus:border-[var(--primary)] md:text-sm" />
                </label>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={primary} disabled={drafting} onClick={() => void draft()}>
                {drafting ? <><HelmWheel /> Drafting parts…</> : "Draft parts"}
              </button>
              <button type="button" className={secondary} onClick={() => setInterviewing(false)}>Cancel</button>
            </div>
          </HelmSays>
        ) : (
          <HelmSays>
            {answered ? (
              <details className="text-sm text-[var(--navy)]">
                <summary className="cursor-pointer text-sm">You answered {brief.filter((b) => b.a.trim()).length} questions. Helm uses them for parts, order and actions.</summary>
                <dl className="mt-2 space-y-1.5 text-xs">
                  {brief.filter((b) => b.a.trim()).map((b, n) => (
                    <div key={n}><dt className="font-semibold">{b.q}</dt><dd className="text-[var(--muted)]">{b.a}</dd></div>
                  ))}
                </dl>
              </details>
            ) : (
              <p className="text-sm text-[var(--navy)]">I&apos;ll ask 2 or 3 questions about what you want, then draft the parts. You keep what fits.</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={primary} disabled={asking || drafting} onClick={() => void interview()}>
                {asking ? <><HelmWheel /> Thinking of questions…</> : answered ? "Interview me again" : "Interview me"}
              </button>
              <button type="button" className={secondary} disabled={asking || drafting} onClick={() => void draft()}>
                {drafting ? <><HelmWheel /> Drafting parts…</> : answered ? "Draft parts from my answers" : "Skip questions, draft parts"}
              </button>
            </div>
          </HelmSays>
        )}
      </div>

      <ol className="mt-3 space-y-2" aria-label="Parts">
        {rows.map((r, n) => {
          const note = r.note;
          return (
            <li key={n} className={`grid grid-cols-[22px_1fr_auto] items-start gap-2.5 rounded-xl border p-3 ${r.suggested ? "border-dashed border-[var(--primary)]/50 bg-[var(--primary-soft)]/30" : "border-[var(--line)] bg-white"}`}>
              <span className="pt-1.5 text-[13px] font-bold text-[var(--muted)]">{n + 1}</span>
              <div className="min-w-0 space-y-1">
                <input value={r.name} maxLength={80} aria-label={`Part ${n + 1} name`} placeholder="Part name"
                  onChange={(e) => edit(n, { name: e.target.value })}
                  className="w-full rounded bg-transparent px-1 py-0.5 text-base font-semibold text-[var(--navy)] outline-none focus:ring-1 focus:ring-[var(--primary)] md:text-sm" />
                <div className="flex items-center gap-1 px-1 text-xs text-[var(--muted)]">
                  <span className="shrink-0">Done when:</span>
                  <input value={r.done_when ?? ""} maxLength={200} aria-label={`Part ${n + 1} done when`} placeholder="what makes this part finished?"
                    onChange={(e) => edit(n, { done_when: e.target.value })}
                    className="min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-base outline-none focus:ring-1 focus:ring-[var(--primary)] md:text-xs" />
                </div>
                {(r.suggested || count(r.orig) > 0) && (
                  <div className="flex flex-wrap gap-1.5 px-1">
                    {r.suggested && <span className={`${tag} bg-[var(--primary-soft)] text-[var(--primary)]`}>Helm&apos;s suggestion</span>}
                    {note && <span className={`${tag} bg-[var(--idea-bg)] font-medium text-[var(--idea)]`}>{note}</span>}
                    {count(r.orig) > 0 && <span className={`${tag} bg-[var(--surface-muted)] text-[var(--muted)]`}>{count(r.orig)} action{count(r.orig) === 1 ? "" : "s"}</span>}
                  </div>
                )}
              </div>
              <button type="button" onClick={() => drop(n)} aria-label={`Remove part ${r.name || n + 1}`}
                title={count(r.orig) ? "Its actions stay on the project, without a part" : "Remove"}
                className="grid size-8 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]">
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          );
        })}
        <li>
          <form className="flex items-center gap-2 rounded-xl border border-dashed border-[var(--line-strong)] px-3 py-1.5"
            onSubmit={(e) => { e.preventDefault(); if (newPart.trim()) { setRows((cur) => [...cur, { name: newPart.trim().slice(0, 80) }]); setNewPart(""); } }}>
            <Plus className="size-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
            <input value={newPart} onChange={(e) => setNewPart(e.target.value)} maxLength={80} placeholder="Add a part" aria-label="Add a part"
              className="min-h-9 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:font-medium placeholder:text-[var(--primary)] md:text-sm" />
            {newPart.trim() && <button className="min-h-8 rounded-lg bg-[var(--primary)] px-3 text-xs font-medium text-white">Add</button>}
          </form>
        </li>
      </ol>

      {dupes.length > 0 && <p role="alert" className="mt-2 text-xs font-medium text-[var(--danger)]">Two parts have the same name. Rename one.</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--muted)]">3 to 7 parts is usually right. Don&apos;t sort them here; order comes next.</p>
        <button type="button" className={primary} disabled={saving || dupes.length > 0 || !rows.some((r) => r.name.trim())} onClick={() => void save()}>
          {saving ? "Saving…" : "Next: put them in order →"}
        </button>
      </div>
    </section>
  );
}

type OrderRow = { name: string; why: string; done_when?: string; waits_on: string[] };

/** Step 3: Helm proposes an order with a reason for each part and what waits on what; he moves parts and approves. */
export function OrderStep({ project, items, onNext, onBack }: {
  project: Pick<Project, "id" | "chunk_order">;
  items: Item[];
  onNext: () => void;
  onBack: () => void;
}) {
  const saved = (project.chunk_order ?? []).filter((p) => p.name);
  const [rows, setRows] = useState<OrderRow[]>(() => saved.map((p) => ({ name: p.name, why: p.why ?? "", done_when: p.done_when, waits_on: p.waits_on ?? [] })));
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingWaits, setEditingWaits] = useState<number | null>(null);
  const unordered = partsOf(project, items).length !== saved.length || saved.some((p) => p.why === undefined);

  async function ask() {
    setAsking(true);
    try {
      const plan = await orderParts(project.id);
      const byName = new Map(saved.map((p) => [p.name, p]));
      setRows(plan.parts.map((p) => ({ name: p.name, why: p.why, done_when: byName.get(p.name)?.done_when, waits_on: p.waits_on })));
      setNote(plan.note);
    } catch { /* error shown */ }
    setAsking(false);
  }

  // A part that has never been ordered gets Helm's proposal straight away.
  useEffect(() => {
    if (unordered && saved.length >= 2) void ask();
  }, []);

  function move(n: number, by: -1 | 1) {
    const to = n + by;
    if (to < 0 || to >= rows.length) return;
    const next = [...rows];
    [next[n], next[to]] = [next[to], next[n]];
    // A part can only wait on parts that come before it.
    setRows(next.map((r, i) => ({ ...r, waits_on: r.waits_on.filter((w) => next.slice(0, i).some((x) => x.name === w)) })));
    setEditingWaits(null);
  }
  const toggleWait = (n: number, name: string) =>
    setRows((cur) => cur.map((r, i) => (i !== n ? r : { ...r, waits_on: r.waits_on.includes(name) ? r.waits_on.filter((w) => w !== name) : [...r.waits_on, name] })));

  async function save() {
    setSaving(true);
    const order: ChunkOrder[] = rows.map((r) => ({
      name: r.name, why: r.why, ...(r.done_when ? { done_when: r.done_when } : {}), ...(r.waits_on.length ? { waits_on: r.waits_on } : {}),
    }));
    const ok = await mutate(db().from("projects").update({ chunk_order: order }).eq("id", project.id));
    setSaving(false);
    if (ok) onNext();
  }

  const num = (name: string) => rows.findIndex((r) => r.name === name) + 1;

  if (saved.length === 0)
    return (
      <section aria-labelledby="bid-order" className={card}>
        <h2 id="bid-order" className={label}>3 · Put the parts in order</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">Break the result into parts first.</p>
        <button type="button" className={`${secondary} mt-3`} onClick={onBack}>← Back to parts</button>
      </section>
    );

  return (
    <section aria-labelledby="bid-order" className={card}>
      <h2 id="bid-order" className={label}>
        3 · Put the parts in order <span className="font-medium normal-case tracking-normal text-[var(--muted)]">· What has to happen first</span>
      </h2>
      {(asking || note) && (
        <div className="mt-3">
          <HelmSays>
            {asking ? <p className="flex items-center gap-2 text-sm text-[var(--navy)]"><HelmWheel /> Working out the order…</p> : <p className="text-sm leading-relaxed text-[var(--navy)]">{note}</p>}
          </HelmSays>
        </div>
      )}
      <ol className="mt-3 space-y-2" aria-label="Order of parts">
        {rows.map((r, n) => (
          <li key={r.name} className="rounded-xl border border-[var(--line)] bg-white p-3">
            <div className="grid grid-cols-[auto_1fr_auto] items-start gap-2.5">
              <div className="flex flex-col">
                <button type="button" onClick={() => move(n, -1)} disabled={n === 0} aria-label={`Move ${r.name} up`}
                  className="grid size-7 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-muted)] disabled:opacity-25"><ArrowUp className="size-4" aria-hidden="true" /></button>
                <button type="button" onClick={() => move(n, 1)} disabled={n === rows.length - 1} aria-label={`Move ${r.name} down`}
                  className="grid size-7 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-muted)] disabled:opacity-25"><ArrowDown className="size-4" aria-hidden="true" /></button>
              </div>
              <div className="min-w-0 pt-1">
                <p className="text-sm font-semibold text-[var(--navy)]">{n + 1}. {r.name}</p>
                {r.why && <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">{r.why}</p>}
              </div>
              <button type="button" onClick={() => setEditingWaits(editingWaits === n ? null : n)} disabled={n === 0}
                aria-label={`What ${r.name} waits on`} aria-expanded={editingWaits === n}
                className={`${tag} mt-1 ${r.waits_on.length ? "bg-[var(--idea-bg)] text-[var(--idea)]" : "bg-[var(--success-bg)] text-[var(--success)]"}`}>
                {r.waits_on.length ? `Waits on ${r.waits_on.map(num).sort((a, b) => a - b).join(", ")}` : n === 0 ? "Start here" : "Can start now"}
              </button>
            </div>
            {editingWaits === n && n > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[var(--line)] pt-2" role="group" aria-label={`${r.name} waits on`}>
                <span className="text-xs text-[var(--muted)]">Waits on:</span>
                {rows.slice(0, n).map((e) => (
                  <button key={e.name} type="button" aria-pressed={r.waits_on.includes(e.name)} onClick={() => toggleWait(n, e.name)}
                    className={`rounded-md border px-2 py-1 text-xs ${r.waits_on.includes(e.name) ? "border-[var(--primary)] bg-[var(--primary-soft)] font-semibold text-[var(--primary)]" : "border-[var(--line)] text-[var(--navy)]"}`}>
                    {num(e.name)}. {e.name}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--muted)]">Move parts with the arrows. Tap a tag to change what a part waits on. Nothing gets a date here.</p>
        <div className="flex flex-wrap gap-2">
          {rows.length >= 2 && (
            <button type="button" className={secondary} disabled={asking} onClick={() => void ask()}>
              {asking ? <><HelmWheel /> Asking…</> : note ? "Ask Helm again" : "Ask Helm to order"}
            </button>
          )}
          <button type="button" className={primary} disabled={saving || asking} onClick={() => void save()}>
            {saving ? "Saving…" : "Use this order →"}
          </button>
        </div>
      </div>
    </section>
  );
}
