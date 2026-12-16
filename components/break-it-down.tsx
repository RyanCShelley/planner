"use client";

// Break it down (Ryan's deck, 2026-12-15): Result (define done) -> Parts -> Order -> Actions.
// Parts live in projects.chunk_order ({name, kind, slots…, why, waits_on}); their actions carry the part name in
// items.chunk. What he says first lives in projects.dump, his interview answers in projects.brief, the result's
// lead measures in projects.measures. Helm only suggests; nothing is saved until he says so.
// v2 (2026-12-16): parts are typed (practice / milestone / rhythm / open) with the slots that make them
// actionable; every empty slot is a question ("Needs your answer"), never a guess.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { changed, db, mutate, showError } from "@/lib/data";
import { today } from "@/lib/dates";
import { draftParts, interviewProject, orderParts, refinePart, sharpenResult, type Dropped, type PartDraft, type Sharpened } from "@/lib/integrations";
import type { BriefAnswer, ChunkOrder, Item, PartKind, Project } from "@/lib/types";
import { MicButton } from "./mic-button";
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

/** A part while editing: `orig` is its saved name (for renames); `note` is why Helm added it; `dropWhy` is
 * Helm's reason to remove a part he already had (tracking, or too vague). */
type Row = ChunkOrder & { orig?: string; isNew?: boolean; note?: string; dropWhy?: string };

const KIND_LABEL: Record<PartKind, string> = { practice: "Practice", milestone: "Milestone", rhythm: "Rhythm", open: "Not a part yet" };
const KIND_HINT: Record<PartKind, string> = {
  practice: "Done again and again: when, how long, when it counts",
  milestone: "Finished once: how much, done when, then next",
  rhythm: "Time with a person: how often, what for",
  open: "Too general to plan yet",
};
const KIND_TONE: Record<PartKind, string> = {
  practice: "bg-[var(--primary-soft)] text-[var(--primary)]",
  milestone: "bg-[#EFE9FB] text-[#5B3FA8]",
  rhythm: "bg-[var(--success-bg)] text-[var(--success)]",
  open: "bg-[var(--idea-bg)] text-[var(--idea)]",
};
const CADENCE_OPTS: [NonNullable<ChunkOrder["cadence"]>, string][] = [["daily", "Every day"], ["weekdays", "Weekdays"], ["days", "Some days"], ["weekly", "Times a week"]];
const WD = ["S", "M", "T", "W", "T", "F", "S"];
const TEXT_KEYS = ["cue", "smallest", "if_slips", "how_much", "done_when", "then_next", "how_often", "for_what", "first_move"] as const;
type TextKey = (typeof TEXT_KEYS)[number];

/** "06:30" -> "6:30 AM". */
export function clock(at: string) {
  const [h, m] = at.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Whether a slot has a value ("when" = a cadence, a time or a cue). */
function has(r: ChunkOrder, field: string) {
  if (field === "when") return !!(r.cadence || r.at || r.cue);
  const v = (r as Record<string, unknown>)[field];
  return v !== undefined && v !== null && v !== "";
}

/** Asks still open: their slot is empty. */
export const openAsks = (r: ChunkOrder) => (r.asks ?? []).filter((a) => a.field === "meaning" || !has(r, a.field));

/** A part as saved: typed slots for its kind only, asks still open, nothing that is just for editing. */
export function toSaved(r: Row): ChunkOrder {
  const out: ChunkOrder = { name: r.name.trim().slice(0, 80) };
  const kind = r.kind;
  if (kind) out.kind = kind;
  const keep: (keyof ChunkOrder)[] =
    kind === "practice" ? ["cadence", "days", "times_per_week", "at", "cue", "minutes", "target_days", "smallest", "if_slips", "first_move", "discipline_id"]
    : kind === "milestone" ? ["how_much", "done_when", "then_next", "first_move"]
    : kind === "rhythm" ? ["how_often", "for_what", "first_move"]
    : kind === "open" ? [] : ["done_when"];
  for (const k of keep) {
    const v = r[k];
    if (typeof v === "string" ? v.trim() : v !== undefined && v !== null) (out as Record<string, unknown>)[k] = typeof v === "string" ? v.trim() : v;
  }
  if (out.cadence !== "days") delete out.days;
  if (out.cadence !== "weekly") delete out.times_per_week;
  const sug = (r.suggested ?? []).filter((k) => has(out, k));
  if (sug.length) out.suggested = sug;
  const asks = openAsks({ ...out, asks: r.asks });
  if (asks.length) out.asks = asks;
  return out;
}

/** Fill a part's empty slots from Helm's draft of the same part; never overwrite what he wrote. */
function fillFrom(r: Row, d: PartDraft): Row {
  const next: Row = { ...r };
  if (!next.kind) next.kind = d.kind;
  for (const [k, v] of Object.entries(d)) {
    if (["name", "why", "suggested", "asks", "kind"].includes(k)) continue;
    if (!has(next, k)) (next as Record<string, unknown>)[k] = v;
  }
  next.suggested = [...new Set([...(r.suggested ?? []), ...d.suggested.filter((k) => !has(r, k))])];
  next.asks = [...openAsks(r), ...d.asks.filter((a) => !(r.asks ?? []).some((x) => x.field === a.field))];
  return next;
}

const fromDraft = (d: PartDraft): Row => {
  const { why, ...rest } = d;
  return { ...rest, isNew: true, note: why || undefined };
};

/** Step 2: Helm drafts typed parts from his dump and answers; every gap is a question, never a guess. */
export function PartsStep({ project, items, result, onNext }: {
  project: Pick<Project, "id" | "chunk_order" | "brief" | "area_id">;
  items: Item[];
  /** The project's result, used as a new Discipline's "why". */
  result: string;
  /** Gets the saved parts, so the next step needn't wait for the page to reload them. */
  onNext: (saved: ChunkOrder[]) => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => partsOf(project, items).map((p) => ({ ...p, orig: p.name })));
  const [brief, setBrief] = useState<BriefAnswer[]>(project.brief ?? []);
  const [dropped, setDropped] = useState<Dropped[]>([]);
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
      const { parts: drafts, dropped: drop } = await draftParts(project.id, answers);
      const lower = (s: string) => s.trim().toLowerCase();
      setRows((cur) => {
        const next = cur.map((r): Row => {
          const d = drafts.find((x) => lower(x.name) === lower(r.name));
          const gone = drop.find((x) => lower(x.name) === lower(r.name));
          return { ...(d ? fillFrom(r, d) : r), dropWhy: gone?.why || (gone ? "Helm suggests removing it" : undefined) };
        });
        for (const d of drafts) if (!next.some((r) => lower(r.name) === lower(d.name))) next.push(fromDraft(d));
        return next;
      });
      setDropped(drop.filter((x) => !rows.some((r) => lower(r.name) === lower(x.name))));
      setInterviewing(false);
    } catch { /* error shown */ }
    setDrafting(false);
  }

  const edit = (n: number, patch: Partial<Row>) => setRows((cur) => cur.map((r, i) => (i === n ? { ...r, ...patch } : r)));
  const drop = (n: number) => setRows((cur) => cur.filter((_, i) => i !== n));
  const replace = (n: number, parts: PartDraft[]) => setRows((cur) => [...cur.slice(0, n), ...parts.map(fromDraft), ...cur.slice(n + 1)]);
  const count = (name?: string) => (name ? items.filter((i) => i.chunk === name).length : 0);

  async function save() {
    const keep = rows.map((r) => ({ ...r, name: r.name.trim().slice(0, 80) })).filter((r) => r.name);
    const names = keep.map((r) => r.name.toLowerCase());
    if (new Set(names).size !== names.length) return; // the duplicate warning is showing
    setSaving(true);
    const renamed = new Map<string, string>();
    for (const r of keep) if (r.orig && r.orig !== r.name) renamed.set(r.orig, r.name);
    const removed = partsOf(project, items).map((p) => p.name).filter((n) => !keep.some((r) => r.orig === n || (!r.orig && r.name === n)));
    let ok = true;
    for (const [from, to] of renamed)
      ok = ok && (await mutate(db().from("items").update({ chunk: to }).eq("project_id", project.id).eq("chunk", from)));
    for (const name of removed)
      if (count(name)) ok = ok && (await mutate(db().from("items").update({ chunk: null }).eq("project_id", project.id).eq("chunk", name)));
    const kept = new Set(keep.map((r) => r.name));
    const order: ChunkOrder[] = keep.map((r) => {
      const was = (project.chunk_order ?? []).find((p) => p.name === r.orig);
      const out = toSaved(r);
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
  const waiting = rows.reduce((s, r) => s + openAsks(r).length, 0);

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
            <p className="text-sm leading-relaxed text-[var(--navy)]">
              Every part says when, how long or how much, when it counts as done, and what comes next. Where I don&apos;t know, I ask instead of guessing.{" "}
              <span className="text-[var(--primary)]">Blue</span> is my suggestion; edit freely.
            </p>
            {answered && (
              <details className="mt-2 text-sm text-[var(--navy)]">
                <summary className="cursor-pointer text-xs text-[var(--muted)]">You answered {brief.filter((b) => b.a.trim()).length} questions. Helm uses them, and what you said under Result.</summary>
                <dl className="mt-2 space-y-1.5 text-xs">
                  {brief.filter((b) => b.a.trim()).map((b, n) => (
                    <div key={n}><dt className="font-semibold">{b.q}</dt><dd className="text-[var(--muted)]">{b.a}</dd></div>
                  ))}
                </dl>
              </details>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={primary} disabled={asking || drafting} onClick={() => void draft()}>
                {drafting ? <><HelmWheel /> Drafting parts…</> : rows.length ? "Redraft parts with Helm" : "Draft parts"}
              </button>
              <button type="button" className={secondary} disabled={asking || drafting} onClick={() => void interview()}>
                {asking ? <><HelmWheel /> Thinking of questions…</> : answered ? "Ask me questions again" : "Ask me questions first"}
              </button>
            </div>
          </HelmSays>
        )}
      </div>

      <ol className="mt-3 space-y-2" aria-label="Parts">
        {rows.map((r, n) => (
          <PartCard key={n} n={n} row={r} count={count(r.orig)} project={project} result={result}
            onChange={(patch) => edit(n, patch)} onDrop={() => drop(n)} onRefined={(parts) => replace(n, parts)} />
        ))}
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

      {dropped.length > 0 && (
        <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
          <span className="font-semibold text-[var(--navy)]">Left out: </span>
          {dropped.map((d, i) => <span key={d.name}>{i > 0 && " · "}<s>{d.name}</s>{d.why && `. ${d.why}`}</span>)}
        </p>
      )}
      {dupes.length > 0 && <p role="alert" className="mt-2 text-xs font-medium text-[var(--danger)]">Two parts have the same name. Rename one.</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--muted)]">
          {waiting > 0 ? `${waiting} question${waiting === 1 ? "" : "s"} still need${waiting === 1 ? "s" : ""} your answer. You can save and come back.` : "3 to 6 parts is usually right. Order comes next."}
        </p>
        <button type="button" className={primary} disabled={saving || dupes.length > 0 || !rows.some((r) => r.name.trim())} onClick={() => void save()}>
          {saving ? "Saving…" : "Next: put them in order →"}
        </button>
      </div>
    </section>
  );
}

const slotBase = "min-h-9 min-w-0 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-base outline-none focus:border-[var(--primary)] md:text-sm";
const slotInput = `${slotBase} w-full`;
const needs = `${tag} bg-[var(--idea-bg)] text-[var(--idea)]`;

/** One typed part: its kind's slots, his words in navy, Helm's suggestions in blue, gaps as questions. */
function PartCard({ n, row: r, count, project, result, onChange, onDrop, onRefined }: {
  n: number; row: Row; count: number; project: Pick<Project, "id" | "area_id">; result: string;
  onChange: (patch: Partial<Row>) => void; onDrop: () => void; onRefined: (parts: PartDraft[]) => void;
}) {
  const [answer, setAnswer] = useState("");
  const [refining, setRefining] = useState(false);
  const [making, setMaking] = useState(false);
  const [added, setAdded] = useState(false);
  const asks = openAsks(r);
  const askFor = (field: string) => asks.find((a) => a.field === field);
  const sug = (k: string) => (r.suggested ?? []).includes(k);
  const set = (k: keyof Row, v: unknown) =>
    onChange({ [k]: v === "" ? undefined : v, suggested: (r.suggested ?? []).filter((x) => x !== k) } as Partial<Row>);
  const name = r.name || `part ${n + 1}`;

  async function refine() {
    if (!answer.trim()) return;
    setRefining(true);
    try { onRefined(await refinePart(project.id, r.name, answer.trim())); } catch { /* error shown */ }
    setRefining(false);
  }

  async function makeDiscipline() {
    if (!r.cadence) return;
    setMaking(true);
    const { data, error } = await db().from("disciplines").insert({
      name: r.name.trim().slice(0, 120), area_id: project.area_id, project_id: project.id, icon: "flame",
      cadence: r.cadence, days: r.cadence === "days" ? r.days : null, times_per_week: r.cadence === "weekly" ? r.times_per_week : null,
      smallest: r.smallest?.slice(0, 200) || null, why: result.slice(0, 2000) || null, target_days: r.target_days ?? null,
      start_date: today(), sort: Date.now() % 1_000_000_000,
    }).select("id").single();
    setMaking(false);
    if (error || !data) return showError(error?.message ?? "Couldn't make the discipline");
    changed();
    onChange({ discipline_id: data.id });
  }

  async function addFirstMove() {
    if (!r.first_move?.trim()) return;
    const ok = await mutate(db().from("items").insert({ title: r.first_move.trim().slice(0, 500), area_id: project.area_id, project_id: project.id, chunk: r.name.trim() || null }));
    if (ok) setAdded(true);
  }

  function Slot({ k, label: l, placeholder, multiline }: { k: TextKey; label: string; placeholder: string; multiline?: boolean }) {
    const a = askFor(k);
    const v = (r[k] as string | undefined) ?? "";
    const cls = `${slotInput} ${sug(k) ? "text-[var(--primary)]" : "text-[var(--navy)]"}`;
    return (
      <>
        <dt className="flex items-center gap-1.5 pt-2 text-xs text-[var(--muted)] md:pt-2">{l}{a && !v && <span className={needs}>Needs your answer</span>}</dt>
        <dd className="min-w-0">
          {multiline
            ? <textarea rows={2} value={v} aria-label={`${name}: ${l}`} placeholder={a?.question ?? placeholder} onChange={(e) => set(k, e.target.value)} className={cls} />
            : <input value={v} maxLength={200} aria-label={`${name}: ${l}`} placeholder={a?.question ?? placeholder} onChange={(e) => set(k, e.target.value)} className={cls} />}
          {a && !v && a.options.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {a.options.map((o) => <button key={o} type="button" onClick={() => set(k, o)} className="rounded-full border border-[var(--line)] bg-white px-2.5 py-1 text-xs text-[var(--navy)] hover:border-[var(--primary)]">{o}</button>)}
            </div>
          )}
        </dd>
      </>
    );
  }

  function NumberSlot({ k, label: l, unit, max }: { k: "minutes" | "target_days"; label: string; unit: string; max: number }) {
    const a = askFor(k);
    const v = r[k];
    return (
      <>
        <dt className="flex items-center gap-1.5 pt-2 text-xs text-[var(--muted)]">{l}{a && !v && <span className={needs}>Needs your answer</span>}</dt>
        <dd className="flex min-w-0 flex-wrap items-center gap-2">
          <input type="number" inputMode="numeric" min={1} max={max} value={v ?? ""} aria-label={`${name}: ${l}`}
            onChange={(e) => { const x = parseInt(e.target.value, 10); set(k, Number.isFinite(x) && x >= 1 && x <= max ? x : ""); }}
            className={`${slotBase} w-24 text-[var(--navy)]`} />
          <span className="text-xs text-[var(--muted)]">{unit}</span>
          {a && !v && <span className="basis-full text-xs text-[var(--muted)]">{a.question}</span>}
        </dd>
      </>
    );
  }

  const kind = r.kind;
  const whenAsk = askFor("when");
  const canDiscipline = kind === "practice" && !!r.cadence && (r.cadence !== "days" || !!r.days?.length) && (r.cadence !== "weekly" || !!r.times_per_week);

  return (
    <li className={`rounded-xl border p-3 md:p-4 ${kind === "open" ? "border-dashed border-[#E5C76B] bg-[#FFFCF2]" : r.isNew ? "border-dashed border-[var(--primary)]/50 bg-[var(--primary-soft)]/20" : "border-[var(--line)] bg-white"}`}
      aria-label={`Part ${n + 1}: ${r.name}`}>
      <div className="grid grid-cols-[22px_1fr_auto] items-start gap-2.5">
        <span className="pt-1.5 text-[13px] font-bold text-[var(--muted)]">{n + 1}</span>
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <input value={r.name} maxLength={80} aria-label={`Part ${n + 1} name`} placeholder="Part name"
              onChange={(e) => onChange({ name: e.target.value })}
              className="min-w-0 flex-1 basis-48 rounded bg-transparent px-1 py-0.5 text-base font-semibold text-[var(--navy)] outline-none focus:ring-1 focus:ring-[var(--primary)] md:text-[15px]" />
            <select value={kind ?? ""} aria-label={`${name}: kind`} title={kind ? KIND_HINT[kind] : "What kind of part is this?"}
              onChange={(e) => onChange({ kind: (e.target.value || undefined) as PartKind | undefined })}
              className={`min-h-7 rounded-md border-0 px-2 text-[11px] font-bold uppercase tracking-wide outline-none ${kind ? KIND_TONE[kind] : "bg-[var(--surface-muted)] text-[var(--muted)]"}`}>
              {!kind && <option value="">Pick a kind</option>}
              {(Object.keys(KIND_LABEL) as PartKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </div>
          {(r.note || r.dropWhy || count > 0 || r.isNew) && (
            <div className="flex flex-wrap gap-1.5 px-1">
              {r.isNew && <span className={`${tag} bg-[var(--primary-soft)] text-[var(--primary)]`}>Helm&apos;s suggestion</span>}
              {r.note && <span className={`${tag} bg-[var(--surface-muted)] font-medium text-[var(--muted)]`}>{r.note}</span>}
              {count > 0 && <span className={`${tag} bg-[var(--surface-muted)] text-[var(--muted)]`}>{count} action{count === 1 ? "" : "s"}</span>}
              {r.dropWhy && <span className={`${tag} bg-[var(--idea-bg)] font-medium text-[var(--idea)]`}>Helm would remove this: {r.dropWhy}</span>}
            </div>
          )}
        </div>
        <button type="button" onClick={onDrop} aria-label={`Remove part ${r.name || n + 1}`}
          title={count ? "Its actions stay on the project, without a part" : "Remove"}
          className="grid size-8 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-2 md:pl-8">
        {kind === "open" ? (
          <div className="space-y-2">
            <p className="text-sm text-[var(--navy)]">{asks[0]?.question ?? "This is too general to plan. What 1 or 2 specific things does it mean for you?"}</p>
            <textarea rows={2} value={answer} onChange={(e) => setAnswer(e.target.value)} aria-label={`What ${name} means`}
              placeholder="Name 1 or 2 specific things" className={`${slotInput} text-[var(--navy)]`} />
            <button type="button" className={primary} disabled={refining || !answer.trim()} onClick={() => void refine()}>
              {refining ? <><HelmWheel /> Making it a part…</> : "Make it a part"}
            </button>
          </div>
        ) : (
          <dl className="grid grid-cols-1 gap-x-3 gap-y-1 md:grid-cols-[190px_1fr]">
            {kind === "practice" && (
              <>
                <dt className="flex items-center gap-1.5 pt-2 text-xs text-[var(--muted)]">When{whenAsk && <span className={needs}>Needs your answer</span>}</dt>
                <dd className="min-w-0 space-y-1.5">
                  {whenAsk && <p className="text-xs text-[var(--muted)]">{whenAsk.question}</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    <select value={r.cadence ?? ""} aria-label={`${name}: how often`} onChange={(e) => set("cadence", e.target.value)}
                      className={`${slotBase} text-[var(--navy)]`}>
                      <option value="">How often?</option>
                      {CADENCE_OPTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    <input type="time" value={r.at ?? ""} aria-label={`${name}: time`} onChange={(e) => set("at", e.target.value)}
                      className={`${slotBase} text-[var(--navy)]`} />
                    {r.cadence === "weekly" && (
                      <label className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
                        <input type="number" min={1} max={7} value={r.times_per_week ?? ""} aria-label={`${name}: times a week`}
                          onChange={(e) => { const x = parseInt(e.target.value, 10); set("times_per_week", x >= 1 && x <= 7 ? x : ""); }}
                          className={`${slotBase} w-16 text-[var(--navy)]`} />
                        times a week
                      </label>
                    )}
                  </div>
                  {r.cadence === "days" && (
                    <div className="flex gap-1" role="group" aria-label={`${name}: days`}>
                      {WD.map((d, i) => {
                        const on = (r.days ?? []).includes(i);
                        return (
                          <button key={i} type="button" aria-pressed={on} aria-label={["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][i]}
                            onClick={() => set("days", on ? (r.days ?? []).filter((x) => x !== i) : [...(r.days ?? []), i].sort())}
                            className={`grid size-8 place-items-center rounded-md border text-xs font-semibold ${on ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[var(--line)] bg-white text-[var(--navy)]"}`}>{d}</button>
                        );
                      })}
                    </div>
                  )}
                  <input value={r.cue ?? ""} maxLength={200} aria-label={`${name}: right after`} placeholder="Right after… (e.g. I get up)"
                    onChange={(e) => set("cue", e.target.value)} className={`${slotInput} ${sug("cue") ? "text-[var(--primary)]" : "text-[var(--navy)]"}`} />
                </dd>
                {NumberSlot({ k: "minutes", label: "How long", unit: "minutes", max: 600 })}
                {NumberSlot({ k: "target_days", label: "Counts as a routine", unit: "days in a row", max: 365 })}
                {Slot({ k: "smallest", label: "Smallest version", placeholder: "On days it falls apart, I'll at least…" })}
                {Slot({ k: "if_slips", label: "If it slips", placeholder: "If …, then I …" })}
              </>
            )}
            {kind === "milestone" && (
              <>
                {Slot({ k: "how_much", label: "How much", placeholder: "e.g. 28 chapters, 1 a day" })}
                {Slot({ k: "done_when", label: "Done when", placeholder: "What is finished, exactly?" })}
                {Slot({ k: "then_next", label: "Then next", placeholder: "What comes after it?" })}
              </>
            )}
            {kind === "rhythm" && (
              <>
                {Slot({ k: "how_often", label: "How often", placeholder: "e.g. every other Tuesday" })}
                {Slot({ k: "for_what", label: "For what", placeholder: "What the time is for" })}
              </>
            )}
            {!kind && Slot({ k: "done_when", label: "Done when", placeholder: "Pick a kind above to make this actionable" })}
            {kind && Slot({ k: "first_move", label: "First move", placeholder: "The first step, one sitting, this week" })}
          </dl>
        )}

        {kind && kind !== "open" && (r.first_move?.trim() || kind === "practice") && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {kind === "practice" && (r.discipline_id ? (
              <Link href={`/disciplines/${r.discipline_id}`} className={`${tag} bg-[var(--success-bg)] text-[var(--success)]`}>
                ✓ Discipline{r.target_days ? ` · streak goal ${r.target_days}` : ""} · on your hub
              </Link>
            ) : (
              <button type="button" className={primary} disabled={!canDiscipline || making} onClick={() => void makeDiscipline()}
                title={canDiscipline ? "Track it as a streak on the hub" : "Say how often first"}>
                {making ? "Making it…" : "Make it a Discipline"}
              </button>
            ))}
            {r.first_move?.trim() && (added ? (
              <span className={`${tag} bg-[var(--success-bg)] text-[var(--success)]`}>✓ First move added to actions</span>
            ) : (
              <button type="button" className={secondary} onClick={() => void addFirstMove()}>Add first move as an action</button>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/** Step 1 extras: what he says first (voice or typing), and Helm's sharper, checkable result with lead measures. */
export function ResultHelp({ project, result, onUseResult }: {
  project: Pick<Project, "id" | "dump" | "measures">;
  result: string;
  onUseResult: (text: string) => Promise<void> | void;
}) {
  const [dump, setDump] = useState(project.dump ?? "");
  const [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState<Sharpened | null>(null);
  const [pick, setPick] = useState<string[]>([]);

  async function saveDump(text = dump) {
    if ((project.dump ?? "") === text.trim()) return true;
    return mutate(db().from("projects").update({ dump: text.trim() || null }).eq("id", project.id));
  }
  async function sharpen() {
    setBusy(true);
    if (await saveDump()) {
      try {
        const s = await sharpenResult(project.id);
        setOffer(s);
        setPick(s.measures);
      } catch { /* error shown */ }
    }
    setBusy(false);
  }
  async function use(withResult: boolean) {
    if (!offer) return;
    if (withResult && offer.result.trim() !== result.trim()) await onUseResult(offer.result);
    const measures = [...new Set([...(project.measures ?? []), ...pick])].slice(0, 6);
    if (pick.length) await mutate(db().from("projects").update({ measures }).eq("id", project.id));
    setOffer(null);
  }

  return (
    <section aria-labelledby="bid-dump" className={card}>
      <h2 id="bid-dump" className={label}>
        Say it first <span className="font-medium normal-case tracking-normal text-[var(--muted)]">· everything in your head about this, in your words</span>
      </h2>
      <div className="mt-2 flex items-start gap-2">
        <textarea rows={4} value={dump} maxLength={6000} onChange={(e) => setDump(e.target.value)} onBlur={() => void saveDump()}
          aria-label="Everything about this project" placeholder="What time, how long, how often, who's involved, what counts, what comes after…"
          className="min-h-24 w-full rounded-lg border border-[var(--line-strong)] bg-white px-3 py-2 text-base text-[var(--navy)] outline-none focus:border-[var(--primary)] md:text-sm" />
        <MicButton label="Dictate" onText={(t) => { const next = dump.trim() ? `${dump.trim()} ${t}` : t; setDump(next); void saveDump(next); }} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={busy || !dump.trim()} onClick={() => void sharpen()}>
          {busy ? <><HelmWheel /> Sharpening…</> : "Sharpen my result with Helm"}
        </button>
      </div>
      {offer && (
        <div className="mt-3">
          <HelmSays>
            <p className="text-xs font-semibold text-[var(--muted)]">A result you can check:</p>
            <p className="mt-1 text-base font-semibold leading-snug text-[var(--navy)]">{offer.result}</p>
            {offer.measures.length > 0 && (
              <>
                <p className="mt-3 text-xs font-semibold text-[var(--muted)]">Lead measures (what you can count each week):</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {offer.measures.map((m) => {
                    const on = pick.includes(m);
                    return (
                      <button key={m} type="button" aria-pressed={on} onClick={() => setPick((p) => (on ? p.filter((x) => x !== m) : [...p, m]))}
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${on ? "border-[var(--success)] bg-[var(--success-bg)] text-[var(--success)]" : "border-[var(--line)] bg-white text-[var(--muted)]"}`}>
                        {on ? "✓ " : ""}{m}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {offer.asks.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-semibold text-[var(--idea)]">Still missing (add to what you said, then sharpen again):</p>
                <ul className="mt-1 list-disc pl-5 text-sm text-[var(--navy)]">{offer.asks.map((a) => <li key={a}>{a}</li>)}</ul>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={primary} onClick={() => void use(true)}>Use this result</button>
              <button type="button" className={secondary} onClick={() => void use(false)}>Keep mine{pick.length ? ", save measures" : ""}</button>
            </div>
          </HelmSays>
        </div>
      )}
    </section>
  );
}

/** The result's lead measures as chips; removable on the Result step. */
export function Measures({ project, editable }: { project: Pick<Project, "id" | "measures">; editable?: boolean }) {
  const [adding, setAdding] = useState("");
  const list = project.measures ?? [];
  if (!list.length && !editable) return null;
  const save = (next: string[]) => void mutate(db().from("projects").update({ measures: next }).eq("id", project.id));
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Lead measures">
      {list.length > 0 && <span className="text-xs font-semibold text-[var(--muted)]">Lead measures:</span>}
      {list.map((m) => (
        <span key={m} className="inline-flex items-center gap-1 rounded-full bg-[var(--success-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--success)]">
          {m}
          {editable && <button type="button" aria-label={`Remove measure ${m}`} onClick={() => save(list.filter((x) => x !== m))}><X className="size-3" aria-hidden="true" /></button>}
        </span>
      ))}
      {editable && list.length < 6 && (
        <form onSubmit={(e) => { e.preventDefault(); const v = adding.trim().slice(0, 80); if (v && !list.includes(v)) save([...list, v]); setAdding(""); }}>
          <input value={adding} onChange={(e) => setAdding(e.target.value)} maxLength={80} aria-label="Add a lead measure" placeholder="+ Add a measure"
            className="min-h-7 w-40 rounded-full border border-dashed border-[var(--line-strong)] bg-transparent px-2.5 text-base outline-none placeholder:text-[var(--primary)] focus:border-[var(--primary)] md:text-xs" />
        </form>
      )}
    </div>
  );
}

type OrderRow = ChunkOrder & { why: string; waits_on: string[] };

/** Step 3: Helm proposes an order with a reason for each part and what waits on what; he moves parts and approves. */
export function OrderStep({ project, items, onNext, onBack }: {
  project: Pick<Project, "id" | "chunk_order">;
  items: Item[];
  onNext: () => void;
  onBack: () => void;
}) {
  const saved = (project.chunk_order ?? []).filter((p) => p.name);
  const [rows, setRows] = useState<OrderRow[]>(() => saved.map((p) => ({ ...p, why: p.why ?? "", waits_on: p.waits_on ?? [] })));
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
      setRows(plan.parts.map((p) => ({ ...byName.get(p.name), name: p.name, why: p.why, waits_on: p.waits_on })));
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
    const order: ChunkOrder[] = rows.map(({ waits_on, ...r }) => ({ ...r, ...(waits_on.length ? { waits_on } : {}) }));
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
