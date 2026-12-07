"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Sparkles, X } from "lucide-react";
import { db, mutate, useGoals, useItems, useProjects } from "@/lib/data";
import { sequenceProject, type SequencePlan } from "@/lib/integrations";
import { orderPlan, outOfOrder } from "@/lib/sequence";
import type { Item } from "@/lib/types";

type Draft = {
  take: string;
  orderNote: string;
  verdicts: Record<string, { maybe: boolean; why: string }>;
  chunks: { name: string; why: string; ids: string[] }[];
  waits: Record<string, string>;
};

const toDraft = (p: SequencePlan): Draft => ({
  take: p.take,
  orderNote: p.order_note,
  verdicts: Object.fromEntries(p.verdicts.map((v) => [v.id, { maybe: v.maybe, why: v.why }])),
  chunks: p.chunks.map((c) => ({ ...c, ids: [...c.ids] })),
  waits: Object.fromEntries(p.waits.map((w) => [w.id, w.on])),
});

const card = "rounded-xl border border-[var(--line)] bg-white p-4 md:p-5";
const stepDot = "grid size-6 shrink-0 place-items-center rounded-full bg-[var(--navy)] text-xs font-bold text-white";
const iconBtn = "grid size-8 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--primary-soft)] disabled:opacity-25";

/**
 * Sort & sequence: Helm proposes Must or Maybe for each open action, an order for the chunks and the actions in
 * them, and which action waits on which. Ryan flips, reorders and approves; nothing is saved (and no dates set)
 * until Approve.
 */
export default function SequencePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { projects } = useProjects();
  const { goals } = useGoals();
  const { items: allItems, loading } = useItems({ open: false });
  const project = projects.find((p) => p.id === id);
  const goal = goals.find((g) => g.project_id === id);
  const items = useMemo(() => allItems.filter((i) => i.project_id === id), [allItems, id]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const doneChunks = useMemo(
    () => orderPlan(items, project?.chunk_order).chunks.filter((c) => c.done && c.name),
    [items, project?.chunk_order],
  );

  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState<{ kind: "chunk"; ci: number } | { kind: "item"; ci: number; ii: number } | null>(null);
  const asked = useRef(false);

  async function ask() {
    setAsking(true);
    setError(null);
    try {
      setDraft(toDraft(await sequenceProject(id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Helm couldn't sequence that. Try again.");
    } finally {
      setAsking(false);
    }
  }
  useEffect(() => {
    if (!project || asked.current) return;
    asked.current = true;
    void ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  const edit = (fn: (d: Draft) => void) =>
    setDraft((d) => {
      if (!d) return d;
      const next: Draft = { ...d, verdicts: { ...d.verdicts }, waits: { ...d.waits }, chunks: d.chunks.map((c) => ({ ...c, ids: [...c.ids] })) };
      fn(next);
      next.chunks = next.chunks.filter((c) => c.ids.length);
      return next;
    });

  function setMaybe(item: Item, maybe: boolean) {
    edit((d) => {
      d.verdicts[item.id] = { why: d.verdicts[item.id]?.why ?? "", maybe };
      if (maybe) {
        d.chunks.forEach((c) => (c.ids = c.ids.filter((x) => x !== item.id)));
        delete d.waits[item.id];
        for (const [k, on] of Object.entries(d.waits)) if (on === item.id) delete d.waits[k];
      } else if (!d.chunks.some((c) => c.ids.includes(item.id))) {
        const name = item.chunk ?? "Other";
        const home = d.chunks.find((c) => c.name.toLowerCase() === name.toLowerCase());
        if (home) home.ids.push(item.id);
        else d.chunks.push({ name, why: "", ids: [item.id] });
      }
    });
  }
  const moveChunk = (from: number, to: number) =>
    edit((d) => {
      if (to < 0 || to >= d.chunks.length) return;
      const [c] = d.chunks.splice(from, 1);
      d.chunks.splice(to, 0, c);
    });
  const moveItem = (ci: number, ii: number, toCi: number, toIi: number) =>
    edit((d) => {
      const target = d.chunks[toCi];
      if (!target || toIi < 0) return;
      const [x] = d.chunks[ci].ids.splice(ii, 1);
      target.ids.splice(Math.min(toIi, target.ids.length), 0, x);
    });

  async function approve() {
    if (!draft) return;
    setSaving(true);
    const chunks = [
      ...doneChunks.map((c) => ({ name: c.name, why: c.why })),
      ...draft.chunks.map((c) => ({ name: c.name, why: c.why })),
    ];
    const rows = [
      ...draft.chunks.flatMap((c) =>
        c.ids.map((x, n) => ({ id: x, must: true, maybe: false, seq: n + 1, chunk: c.name, waits_on: draft.waits[x] ?? null })),
      ),
      ...Object.entries(draft.verdicts)
        .filter(([x, v]) => v.maybe && byId.has(x))
        .map(([x]) => ({ id: x, must: false, maybe: true, seq: null, chunk: byId.get(x)?.chunk ?? null, waits_on: null })),
    ];
    const ok = await mutate(db().rpc("apply_sequence", { p_project: id, p_chunks: chunks, p_items: rows }));
    setSaving(false);
    if (ok) router.push(`/projects/${id}`);
  }

  if (!project) return loading ? null : <p className="text-sm text-[var(--muted)]">Project not found.</p>;

  const offset = doneChunks.length;
  const order = draft ? draft.chunks.flatMap((c) => c.ids) : [];
  const steps = new Map<string, string>();
  draft?.chunks.forEach((c, ci) => c.ids.forEach((x, ii) => steps.set(x, `${ci + 1 + offset}.${ii + 1}`)));
  const waits = new Map(Object.entries(draft?.waits ?? {}));
  const bad = outOfOrder(order, waits);
  const listed = draft ? [...order, ...Object.keys(draft.verdicts).filter((x) => !order.includes(x))].filter((x) => byId.has(x)) : [];
  const maybes = listed.filter((x) => draft?.verdicts[x]?.maybe);
  const mustCount = listed.length - maybes.length;
  const upNextChunk = draft?.chunks.findIndex((c) => c.ids.some((x) => !waits.has(x) || byId.get(waits.get(x)!)?.done_at)) ?? -1;

  return (
    <div className="mx-auto max-w-[900px] space-y-4 pb-10">
      <Link href={`/projects/${id}`} className="text-xs font-medium text-[var(--muted)] hover:text-[var(--navy)]">← {project.title}</Link>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--navy)]">Sort &amp; sequence the plan</h1>
        {goal && (
          <p className="mt-1 text-xs text-[var(--muted)]">
            Result: <b className="text-[var(--navy)]">{goal.goal}</b>{project.finish_date ? ` · by ${project.finish_date}` : ""}
          </p>
        )}
      </div>

      {asking && (
        <div role="status" className={`${card} flex items-center gap-2 text-sm text-[var(--muted)]`}>
          <Sparkles className="size-4 animate-pulse text-[var(--primary)]" aria-hidden="true" /> Helm is sorting and sequencing your actions…
        </div>
      )}
      {error && !asking && (
        <div role="alert" className={`${card} flex flex-wrap items-center justify-between gap-2 text-sm`}>
          <span className="text-[var(--danger)]">{error}</span>
          <button type="button" onClick={() => void ask()} className="min-h-9 rounded-lg border border-[var(--line)] px-3 text-xs font-semibold">Try again</button>
        </div>
      )}
      {draft && !asking && listed.length === 0 && (
        <div className={`${card} text-sm text-[var(--muted)]`}>No open actions to sequence yet. Add some on the project first.</div>
      )}

      {draft && !asking && listed.length > 0 && (
        <>
          <section aria-labelledby="must-maybe" className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={stepDot}>1</span>
                <h2 id="must-maybe" className="text-xs font-bold uppercase tracking-wider text-[var(--navy)]">Must or Maybe</h2>
                <span className="hidden text-xs text-[var(--muted)] sm:inline">· Does it move the Result now?</span>
              </div>
              <span className="text-xs text-[var(--muted)]">{mustCount} Must · {maybes.length} Maybe</span>
            </div>
            {draft.take && <HelmSays label="Helm's take:" text={draft.take} />}
            <div className="divide-y divide-[var(--surface-muted)] rounded-xl border border-[var(--line)]">
              {listed.map((x) => {
                const item = byId.get(x)!;
                const v = draft.verdicts[x];
                return (
                  <div key={x} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-[var(--text)]">{item.title}</div>
                      {v?.why && <div className="text-xs text-[var(--muted)]">{v.why}</div>}
                    </div>
                    <div role="radiogroup" aria-label={`Must or Maybe: ${item.title}`} className="flex shrink-0 overflow-hidden rounded-lg border border-[var(--line)] text-xs font-semibold">
                      {(["Must", "Maybe"] as const).map((label) => {
                        const on = (label === "Maybe") === !!v?.maybe;
                        return (
                          <button key={label} type="button" role="radio" aria-checked={on} onClick={() => setMaybe(item, label === "Maybe")}
                            className={`min-h-9 w-16 ${on ? (label === "Must" ? "bg-[var(--navy)] text-white" : "bg-[var(--surface-muted)] text-[var(--navy)]") : "bg-white text-[var(--muted)]"}`}>
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="order-ops" className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={stepDot}>2</span>
                <h2 id="order-ops" className="text-xs font-bold uppercase tracking-wider text-[var(--navy)]">Order of operations</h2>
                <span className="hidden text-xs text-[var(--muted)] sm:inline">· What has to happen first?</span>
              </div>
              <button type="button" onClick={() => void ask()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 text-xs font-semibold text-[var(--navy)] hover:border-[var(--primary)]">
                <Sparkles className="size-3.5" aria-hidden="true" /> Ask Helm again
              </button>
            </div>
            <HelmSays label="Proposed order:" text={`${draft.orderNote ? `${draft.orderNote} ` : ""}Drag steps or actions to reorder, or use the arrows.`} />
            <ol className="overflow-hidden rounded-xl border border-[var(--line)]">
              {doneChunks.map((c, n) => (
                <li key={`done-${c.name}`} className="flex gap-3 border-b border-[var(--line)] bg-white p-3 last:border-0">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--success)] text-xs font-bold text-white" aria-label={`Step ${n + 1}, done`}>✓</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2"><b className="text-sm text-[var(--navy)]">{c.name}</b><span className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] text-[var(--muted)]">Done</span></div>
                    {c.items.map((i) => <div key={i.id} className="mt-1 text-sm text-[var(--muted)] line-through">{i.title}</div>)}
                  </div>
                </li>
              ))}
              {draft.chunks.map((c, ci) => (
                <li key={c.name} aria-label={`Step ${ci + 1 + offset}: ${c.name}`}
                  onDragOver={(e) => drag && e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (drag?.kind === "chunk") moveChunk(drag.ci, ci);
                    else if (drag?.kind === "item" && drag.ci !== ci) moveItem(drag.ci, drag.ii, ci, c.ids.length);
                    setDrag(null);
                  }}
                  className={`flex gap-2 border-b border-[var(--line)] p-3 last:border-0 ${ci === upNextChunk ? "bg-[var(--primary-soft)] shadow-[inset_3px_0_0_var(--primary)]" : "bg-white"}`}>
                  <span draggable onDragStart={() => setDrag({ kind: "chunk", ci })} onDragEnd={() => setDrag(null)}
                    className="hidden cursor-grab pt-1 text-[var(--line-strong)] md:block" aria-hidden="true"><GripVertical className="size-4" /></span>
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--primary)] text-xs font-bold text-white">{ci + 1 + offset}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <b className="text-sm text-[var(--navy)]">{c.name}</b>
                      <span className="flex items-center gap-1">
                        {ci === upNextChunk && <span className="rounded-md bg-[var(--primary)] px-2 py-0.5 text-[11px] font-bold text-white">Up next</span>}
                        <button type="button" className={iconBtn} disabled={ci === 0} onClick={() => moveChunk(ci, ci - 1)} aria-label={`Move ${c.name} earlier`}><ArrowUp className="size-4" /></button>
                        <button type="button" className={iconBtn} disabled={ci === draft.chunks.length - 1} onClick={() => moveChunk(ci, ci + 1)} aria-label={`Move ${c.name} later`}><ArrowDown className="size-4" /></button>
                      </span>
                    </div>
                    {c.why && <p className="text-xs text-[var(--muted)]">{c.why}</p>}
                    <ul className="mt-1">
                      {c.ids.map((x, ii) => {
                        const item = byId.get(x);
                        if (!item) return null;
                        const on = waits.get(x);
                        return (
                          <li key={x} draggable onDragStart={(e) => { e.stopPropagation(); setDrag({ kind: "item", ci, ii }); }} onDragEnd={() => setDrag(null)}
                            onDragOver={(e) => drag?.kind === "item" && e.preventDefault()}
                            onDrop={(e) => { if (drag?.kind !== "item") return; e.preventDefault(); e.stopPropagation(); moveItem(drag.ci, drag.ii, ci, ii); setDrag(null); }}
                            className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1 text-sm md:cursor-grab">
                            <span className="w-7 text-[11px] font-bold text-[var(--muted)]">{steps.get(x)}</span>
                            <span className="min-w-0 flex-1 basis-[calc(100%-2.5rem)] text-[var(--text)] sm:basis-auto">{item.title}</span>
                            {on && (
                              <span className="ml-9 inline-flex sm:ml-0 items-center gap-1 rounded-md bg-[var(--idea-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--idea)]">
                                Waits on {steps.get(on)}
                                <button type="button" aria-label={`${item.title} doesn't wait on anything`} onClick={() => edit((d) => { delete d.waits[x]; })}><X className="size-3" /></button>
                              </span>
                            )}
                            {bad.has(x) && <span role="alert" className="rounded-md bg-[var(--danger-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--danger)]">Comes before {steps.get(on!)}, which it waits on</span>}
                            <span className="ml-auto flex">
                              <button type="button" className={iconBtn} disabled={ii === 0} onClick={() => moveItem(ci, ii, ci, ii - 1)} aria-label={`Move ${item.title} earlier`}><ArrowUp className="size-3.5" /></button>
                              <button type="button" className={iconBtn} disabled={ii === c.ids.length - 1} onClick={() => moveItem(ci, ii, ci, ii + 1)} aria-label={`Move ${item.title} later`}><ArrowDown className="size-3.5" /></button>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </li>
              ))}
              {maybes.length > 0 && (
                <li className="border-t border-dashed border-[var(--line-strong)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--muted)]">
                  Maybe shelf ({maybes.length}) · {maybes.map((x) => byId.get(x)?.title).join(" · ")}
                </li>
              )}
            </ol>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[var(--muted)]">Nothing gets a date here. Dates still come from you, one step at a time.</span>
              <div className="flex gap-2">
                <Link href={`/projects/${id}`} className="inline-flex min-h-10 items-center rounded-lg border border-[var(--line)] px-4 text-sm font-semibold text-[var(--navy)]">Back</Link>
                <button type="button" onClick={() => void approve()} disabled={saving}
                  className="min-h-10 rounded-lg bg-[var(--primary)] px-4 text-sm font-semibold text-white disabled:opacity-40">
                  {saving ? "Saving…" : "Approve order"}
                </button>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function HelmSays({ label, text }: { label: string; text: string }) {
  return (
    <div className="my-3 flex gap-2.5 rounded-lg bg-[var(--primary-soft)] px-3 py-2.5 text-sm leading-relaxed text-[var(--text)]">
      <Sparkles className="mt-0.5 size-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
      <p><b className="text-[var(--primary)]">{label}</b> {text}</p>
    </div>
  );
}
