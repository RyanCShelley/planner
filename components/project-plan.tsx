"use client";

// Result-first projects (Ryan's notebook, 2026-12-17): Result -> By when -> Ideas -> Sharpen (Must or Maybe) ->
// Group & order -> Schedule the musts. Ideas are project items with items.idea (off every task list until he calls
// them Must or Maybe); Maybes sit on the project's Maybe shelf (items.maybe) and come up in Weekly Review. Parts
// are the groups: projects.chunk_order holds their order and why, items.chunk which group an action is in.
// Helm only suggests (ideas from a web search, a sharpened rewrite, groups); what he keeps is saved here.

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ExternalLink, Plus, X } from "lucide-react";
import { changed, db, mutate, showError } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { deleteTask } from "@/lib/task-moves";
import { findIdeas, groupIdeas, sharpenIdeas, type IdeaSuggestion, type SharpenDraft } from "@/lib/integrations";
import { orderPlan } from "@/lib/sequence";
import type { ActionKind, ActionSpec, ChunkOrder, Item, Milestone, PartAsk, Project, Repeat } from "@/lib/types";
import { EditText } from "./plan-ui";
import { MicButton } from "./mic-button";
import { ProjectActionGroups } from "./project-actions";
import { AddProjectAction } from "./add-project-action";
import { HelmWheel } from "./ui/helm-working";

export type Step = "result" | "when" | "ideas" | "sharpen" | "group" | "schedule";
export const STEPS: { key: Step; label: string }[] = [
  { key: "result", label: "Result" },
  { key: "when", label: "By when" },
  { key: "ideas", label: "Ideas" },
  { key: "sharpen", label: "Sharpen" },
  { key: "group", label: "Group & order" },
  { key: "schedule", label: "Schedule" },
];

/** A Must: decided, and needed for the result. Ideas aren't decided yet; Maybes wait on the shelf. */
export const isMust = (i: Item) => !i.idea && !i.maybe;
const open = (i: Item) => !i.done_at;

/** The project's parts: the saved list, then any chunk names its actions carry that the list doesn't have yet. */
export function partsOf(project: Pick<Project, "chunk_order">, items: Item[]): ChunkOrder[] {
  const saved = (project.chunk_order ?? []).filter((p) => p.name);
  const known = new Set(saved.map((p) => p.name));
  const extra = [...new Set(items.map((i) => i.chunk).filter((c): c is string => !!c && !known.has(c)))];
  return [...saved, ...extra.map((name) => ({ name }))];
}

const scheduled = (i: Item) => !!i.due_date || !!i.spec?.discipline_id;

/** Which steps are done. "By when" is the date on the Result card; the page never opens on it. */
export function stepsDone(resultSet: boolean, project: Pick<Project, "chunk_order" | "finish_date">, items: Item[]): Record<Step, boolean> {
  const live = items.filter(open);
  const decided = live.filter((i) => !i.idea);
  const names = new Set((project.chunk_order ?? []).map((p) => p.name));
  const ideas = items.length > 0;
  const sharpen = ideas && !live.some((i) => i.idea);
  const group = sharpen && names.size > 0 && decided.every((i) => !!i.chunk && names.has(i.chunk));
  return {
    result: resultSet,
    when: !!project.finish_date,
    ideas,
    sharpen,
    group,
    schedule: group && decided.some(isMust) && decided.filter(isMust).every(scheduled),
  };
}

/** Where the page opens: the first step not done yet (By when aside), or Schedule once the plan is set. */
export function firstStep(done: Record<Step, boolean>): Step {
  const next = (["result", "ideas", "sharpen", "group"] as Step[]).find((s) => !done[s]);
  return next ?? "schedule";
}

export function Stepper({ step, done, onStep }: { step: Step; done: Record<Step, boolean>; onStep: (s: Step) => void }) {
  return (
    <nav aria-label="Plan steps" className="flex gap-1.5 overflow-x-auto pb-0.5">
      {STEPS.map((s, n) => {
        const on = s.key === step;
        return (
          <button key={s.key} type="button" onClick={() => onStep(s.key)} aria-current={on ? "step" : undefined} aria-label={s.label}
            className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border bg-white px-2.5 text-xs font-semibold sm:px-3 sm:text-[13px] ${on ? "border-[var(--primary)] text-[var(--navy)] shadow-[0_0_0_3px_var(--primary-soft)]" : done[s.key] ? "border-[var(--line)] text-[var(--navy)]" : "border-[var(--line)] text-[var(--muted)]"}`}>
            <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] ${on ? "bg-[var(--primary)] text-white" : done[s.key] ? "bg-[var(--success)] text-white" : "bg-[var(--surface-muted)] text-[var(--navy)]"}`}>
              {done[s.key] && !on ? "✓" : n + 1}
            </span>
            <span className={on ? "" : "hidden md:inline"}>{s.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

const card = "rounded-xl border border-[var(--line)] bg-white p-4 md:p-5";
const label = "text-xs font-bold uppercase tracking-wider text-[var(--navy)]";
const hint = "font-medium normal-case tracking-normal text-[var(--muted)]";
const primary = "inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 text-xs font-semibold text-white disabled:opacity-40";
const secondary = "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-white px-3 text-xs font-semibold text-[var(--navy)] hover:border-[var(--primary)] disabled:opacity-40";
const helmBox = "rounded-xl border border-[var(--primary-soft)] bg-[var(--primary-soft)]/60 p-3 md:p-4";
const chip = "inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-xs font-semibold";
const TONE = {
  b: "bg-[var(--primary-soft)] text-[var(--primary)]",
  n: "bg-[var(--surface-muted)] text-[var(--navy)]",
  ok: "bg-[var(--success-bg)] text-[var(--success)]",
  q: "bg-[var(--idea-bg)] text-[var(--idea)]",
};
const inputBase = "min-h-9 min-w-0 rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-base text-[var(--navy)] outline-none focus:border-[var(--primary)] md:text-sm";
const input = `${inputBase} w-full`;

function StepHead({ n, title, children }: { n: number; title: string; children?: React.ReactNode }) {
  return (
    <h2 className={`${label} flex flex-wrap items-center gap-2`}>
      <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-[var(--navy)] text-[11px] text-white">{n}</span>
      {title}
      {children && <span className={hint}>· {children}</span>}
    </h2>
  );
}

const save = (id: string, patch: Partial<Item>) => mutate(db().from("items").update(patch).eq("id", id));

// --- Step 3: Ideas --------------------------------------------------------------------------------------------

/** Capture, no judging: one idea per line, typed or spoken, plus ideas Helm finds from what worked for others. */
export function IdeasStep({ project, items, onNext }: {
  project: Pick<Project, "id" | "area_id">;
  items: Item[];
  onNext: () => void;
}) {
  const ideas = items.filter((i) => open(i) && i.idea);
  const decided = items.filter((i) => open(i) && !i.idea).length;
  const [text, setText] = useState("");
  const [finding, setFinding] = useState(false);
  const [found, setFound] = useState<{ ideas: IdeaSuggestion[]; searched: boolean } | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());

  async function add(title: string, extra: Partial<Item> = {}) {
    const t = title.trim().slice(0, 500);
    if (!t) return false;
    return mutate(db().from("items").insert({ title: t, area_id: project.area_id, project_id: project.id, idea: true, ...extra }));
  }
  async function addLines(raw: string) {
    for (const line of raw.split(/\n+/)) await add(line);
  }
  async function find() {
    setFinding(true);
    try { setFound(await findIdeas(project.id)); } catch { /* error shown */ }
    setFinding(false);
  }
  async function take(s: IdeaSuggestion) {
    const notes = [s.why, s.source_url ? `Source: ${s.source_title ? `${s.source_title} ` : ""}${s.source_url}` : ""].filter(Boolean).join("\n");
    if (await add(s.title, { source: "Helm idea", notes: notes || null })) setAdded((cur) => new Set(cur).add(s.title));
  }

  return (
    <section aria-labelledby="plan-ideas" className={card}>
      <div id="plan-ideas"><StepHead n={3} title="Ideas">How could you get there? Just capture. No judging yet.</StepHead></div>
      {ideas.length > 0 && (
        <ul className="mt-3 divide-y divide-[var(--line)] rounded-lg border border-[var(--line)]" aria-label="Ideas">
          {ideas.map((i) => (
            <li key={i.id} className="flex items-center gap-2 px-3 py-1.5">
              <EditText value={i.title} label={`Idea: ${i.title}`} wrap onSave={(v) => v.trim() && v.trim() !== i.title && void save(i.id, { title: v.trim() })}
                className="min-w-0 flex-1 bg-transparent py-1 text-sm text-[var(--navy)] outline-none" />
              {i.source === "Helm idea" && <span className="shrink-0 text-[11px] text-[var(--muted)]">Helm idea</span>}
              <button type="button" onClick={() => deleteTask(i)} aria-label={`Remove idea ${i.title}`}
                className="grid size-8 shrink-0 place-items-center rounded-md text-[var(--muted)] hover:text-[var(--danger)]"><X className="size-4" aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      )}
      {decided > 0 && <p className="mt-2 text-xs text-[var(--muted)]">{decided} already sharpened into Musts and Maybes.</p>}
      <form className="mt-3 flex items-center gap-2" onSubmit={async (e) => { e.preventDefault(); if (await add(text)) setText(""); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} aria-label="Add an idea" placeholder="Add an idea… (Enter for the next one)"
          className={`${inputBase} flex-1`} />
        <MicButton label="Say ideas" onText={(t) => void addLines(t)} />
        {text.trim() && <button className={primary}>Add</button>}
      </form>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={secondary} disabled={finding} onClick={() => void find()}>
          {finding ? <><HelmWheel /> Looking at what worked for others…</> : "✦ Find ideas with Helm"}
        </button>
        <button type="button" className={primary} disabled={!items.length} onClick={onNext}>Next: sharpen them →</button>
      </div>
      {found && (
        <div className={`${helmBox} mt-3`} aria-label="Ideas from Helm">
          <p className="mb-1 text-xs font-bold text-[var(--primary)]">✦ {found.searched ? "What has worked for others" : "Ideas from Helm (no web search this time)"}</p>
          <ul className="divide-y divide-[var(--primary)]/15">
            {found.ideas.map((s) => (
              <li key={s.title} className="flex flex-wrap items-start gap-2 py-2">
                <div className="min-w-0 flex-1 basis-60 text-sm text-[var(--navy)]">
                  {s.title}
                  <span className="mt-0.5 block text-xs text-[var(--muted)]">
                    {s.why}
                    {s.source_url && (
                      <> · <a href={s.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline">{s.source_title || "source"}<ExternalLink className="size-3" aria-hidden="true" /></a></>
                    )}
                  </span>
                </div>
                {added.has(s.title)
                  ? <span className={`${chip} ${TONE.ok}`}>✓ Added</span>
                  : <button type="button" className={`${secondary} min-h-8`} onClick={() => void take(s)} aria-label={`Add idea: ${s.title}`}><Plus className="size-3.5" aria-hidden="true" /> Add</button>}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-[var(--muted)]">Nothing is added until you tap Add.</p>
        </div>
      )}
    </section>
  );
}

// --- Step 4: Sharpen ------------------------------------------------------------------------------------------

const KIND_LABEL: Record<ActionKind, string> = { once: "One-time", practice: "Practice", milestone: "Milestone", rhythm: "With a person" };
const REPEAT_LABEL: Partial<Record<Repeat, string>> = { daily: "Every day", weekdays: "Weekdays", weekly: "Weekly", biweekly: "Every other week", monthly: "Monthly" };
const WD = ["S", "M", "T", "W", "T", "F", "S"];
const WD_NAME = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "06:30:00" -> "6:30 AM". */
export function clock(at: string) {
  const [h, m] = at.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

function repeatLabel(i: Pick<Item, "repeat" | "repeat_days">) {
  if (i.repeat === "days") return (i.repeat_days ?? []).map((d) => WD_NAME[d]).join("/");
  return REPEAT_LABEL[i.repeat] ?? "";
}

/** Whether a detail is filled ("when" = a repeat, a time or a cue). */
function filled(i: Pick<Item, "repeat" | "est_min" | "spec">, field: string) {
  const s = i.spec ?? {};
  if (field === "when") return i.repeat !== "never" || !!s.at || !!s.cue;
  if (field === "minutes") return !!i.est_min;
  const v = (s as Record<string, unknown>)[field];
  return v !== undefined && v !== null && v !== "";
}
const openAsks = (i: Pick<Item, "repeat" | "est_min" | "spec">): PartAsk[] => (i.spec?.asks ?? []).filter((a) => !filled(i, a.field));

/** The action's details as one line of chips. */
function chipsFor(i: Item): { text: string; tone: keyof typeof TONE }[] {
  const s = i.spec ?? {};
  const when = [repeatLabel(i), s.at ? clock(s.at) : "", i.est_min ? `${i.est_min} min` : ""].filter(Boolean).join(" · ");
  const out: { text: string; tone: keyof typeof TONE }[] = [];
  if (s.kind || when) out.push({ text: [s.kind ? KIND_LABEL[s.kind] : "", when].filter(Boolean).join(" · "), tone: "b" });
  if (s.cue) out.push({ text: `Right after ${s.cue}`, tone: "n" });
  if (s.how_often) out.push({ text: s.how_often, tone: "n" });
  if (s.for_what) out.push({ text: `For: ${s.for_what}`, tone: "n" });
  if (s.done_when) out.push({ text: `Done when: ${s.done_when}`, tone: "n" });
  if (s.then_next) out.push({ text: `Then: ${s.then_next}`, tone: "n" });
  if (s.target_days) out.push({ text: `Routine at ${s.target_days} days in a row`, tone: "ok" });
  if (s.first_move) out.push({ text: `First move: ${s.first_move}`, tone: "n" });
  if (s.discipline_id) out.push({ text: "✓ Tracked as a Discipline", tone: "ok" });
  for (const a of openAsks(i)) out.push({ text: `Needs your answer: ${a.question}`, tone: "q" });
  return out;
}

function MustMaybe({ item }: { item: Item }) {
  const state = item.idea ? null : item.maybe ? "maybe" : "must";
  const btn = (on: boolean) => `min-h-8 px-3 text-xs font-semibold ${on ? "bg-[var(--navy)] text-white" : "bg-white text-[var(--muted)] hover:text-[var(--navy)]"}`;
  return (
    <div role="group" aria-label={`${item.title}: Must or Maybe`} className="inline-flex shrink-0 overflow-hidden rounded-lg border border-[var(--line-strong)]">
      <button type="button" aria-pressed={state === "must"} className={btn(state === "must")}
        onClick={() => void save(item.id, { idea: false, maybe: false })}>Must</button>
      <button type="button" aria-pressed={state === "maybe"} className={`${btn(state === "maybe")} border-l border-[var(--line-strong)]`}
        onClick={() => void save(item.id, { idea: false, maybe: true, seq: null, waits_on: null })}>Maybe</button>
    </div>
  );
}

type Draft = { kind: ActionKind; repeat: Repeat; repeat_days: number[]; est_min: string; spec: ActionSpec };
const TEXT_FIELDS: Record<ActionKind, [keyof ActionSpec, string, string][]> = {
  once: [["done_when", "Done when", "What is finished, exactly?"], ["first_move", "First move", "The first step, one sitting"]],
  practice: [["cue", "Right after", "e.g. I pour my coffee"], ["smallest", "Smallest version", "On days it falls apart, I'll at least…"],
    ["if_slips", "If it slips", "If …, then I …"], ["first_move", "First move", "The first step, one sitting, this week"]],
  milestone: [["done_when", "Done when", "What is finished, exactly?"], ["then_next", "Then next", "What comes after it?"],
    ["first_move", "First move", "The first step, one sitting, this week"]],
  rhythm: [["how_often", "How often", "e.g. every other Tuesday"], ["for_what", "For what", "What the time is for"],
    ["first_move", "First move", "e.g. text him to set the first time"]],
};

/** Every detail of one action, by kind. Saves when he presses Done. */
function ActionDetails({ item, onClose }: { item: Item; onClose: () => void }) {
  const [d, setD] = useState<Draft>(() => ({
    kind: item.spec?.kind ?? "once", repeat: item.repeat, repeat_days: item.repeat_days ?? [],
    est_min: item.est_min ? String(item.est_min) : "", spec: { ...(item.spec ?? {}) },
  }));
  const [busy, setBusy] = useState(false);
  const setSpec = (k: keyof ActionSpec, v: string | number | undefined) => setD((x) => ({ ...x, spec: { ...x.spec, [k]: v === "" ? undefined : v } }));
  const ask = (field: string) => openAsks({ repeat: d.repeat, est_min: Number(d.est_min) || null, spec: d.spec }).find((a) => a.field === field);

  async function done() {
    setBusy(true);
    const minutes = parseInt(d.est_min, 10);
    const keep = new Set<string>(["kind", "discipline_id", "asks", "target_days", "at", ...TEXT_FIELDS[d.kind].map(([k]) => k)]);
    const spec: ActionSpec = Object.fromEntries(Object.entries({ ...d.spec, kind: d.kind }).filter(([k, v]) => keep.has(k) && v !== undefined && v !== "")) as ActionSpec;
    if (d.kind !== "practice") delete spec.target_days;
    if (d.kind !== "practice" && d.kind !== "rhythm") delete spec.at;
    const repeat: Repeat = d.kind === "practice" || d.kind === "rhythm" ? (d.repeat === "days" && !d.repeat_days.length ? "never" : d.repeat) : "never";
    // A dated task takes the new time too (a time needs a date, so undated ones keep it in spec.at).
    const next = { repeat, repeat_days: repeat === "days" ? d.repeat_days : null, ...(item.due_date ? { due_time: spec.at ?? null } : {}), est_min: Number.isFinite(minutes) && minutes > 0 ? Math.min(minutes, 600) : null };
    const asks = openAsks({ ...next, spec });
    if (asks.length) spec.asks = asks; else delete spec.asks;
    const ok = await save(item.id, { ...next, spec });
    setBusy(false);
    if (ok) onClose();
  }

  // Called as a function, not a component, so typing doesn't remount the input.
  const field = (k: keyof ActionSpec, l: string, ph: string) => {
    const a = ask(k);
    const v = (d.spec[k] as string | undefined) ?? "";
    return (
      <Fragment key={k}>
        <dt className="flex items-center gap-1.5 pt-2 text-xs text-[var(--muted)]">{l}{a && <span className={`${chip} ${TONE.q} px-2 text-[10px]`}>Needs your answer</span>}</dt>
        <dd className="min-w-0">
          <input value={v} maxLength={200} aria-label={`${item.title}: ${l}`} placeholder={a?.question ?? ph} onChange={(e) => setSpec(k, e.target.value)} className={input} />
          {a && !v && a.options.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {a.options.map((o) => <button key={o} type="button" onClick={() => setSpec(k, o)} className="rounded-full border border-[var(--line)] bg-white px-2.5 py-1 text-xs text-[var(--navy)] hover:border-[var(--primary)]">{o}</button>)}
            </div>
          )}
        </dd>
      </Fragment>
    );
  };

  return (
    <div className="mt-3 border-t border-[var(--line)] pt-3">
      <dl className="grid grid-cols-1 gap-x-3 gap-y-1 md:grid-cols-[150px_1fr]">
        <dt className="pt-2 text-xs text-[var(--muted)]">Kind</dt>
        <dd>
          <select value={d.kind} aria-label={`${item.title}: kind`} onChange={(e) => setD((x) => ({ ...x, kind: e.target.value as ActionKind }))} className={input}>
            {(Object.keys(KIND_LABEL) as ActionKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </dd>
        {(d.kind === "practice" || d.kind === "rhythm") && (
          <>
            <dt className="flex items-center gap-1.5 pt-2 text-xs text-[var(--muted)]">When{ask("when") && <span className={`${chip} ${TONE.q} px-2 text-[10px]`}>Needs your answer</span>}</dt>
            <dd className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <select value={d.repeat} aria-label={`${item.title}: how often`} onChange={(e) => setD((x) => ({ ...x, repeat: e.target.value as Repeat }))} className={`${inputBase} w-auto`}>
                  <option value="never">Pick how often</option>
                  <option value="daily">Every day</option>
                  <option value="weekdays">Weekdays</option>
                  <option value="days">Some days</option>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every other week</option>
                  <option value="monthly">Monthly</option>
                </select>
                <input type="time" value={d.spec.at ?? ""} aria-label={`${item.title}: time`} onChange={(e) => setSpec("at", e.target.value)} className={`${inputBase} w-auto`} />
              </div>
              {d.repeat === "days" && (
                <div className="flex gap-1" role="group" aria-label={`${item.title}: days`}>
                  {WD.map((w, n) => {
                    const on = d.repeat_days.includes(n);
                    return (
                      <button key={n} type="button" aria-pressed={on} aria-label={WD_NAME[n]}
                        onClick={() => setD((x) => ({ ...x, repeat_days: on ? x.repeat_days.filter((y) => y !== n) : [...x.repeat_days, n].sort() }))}
                        className={`grid size-8 place-items-center rounded-md border text-xs font-semibold ${on ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[var(--line)] bg-white text-[var(--navy)]"}`}>{w}</button>
                    );
                  })}
                </div>
              )}
            </dd>
          </>
        )}
        <dt className="flex items-center gap-1.5 pt-2 text-xs text-[var(--muted)]">How long{ask("minutes") && <span className={`${chip} ${TONE.q} px-2 text-[10px]`}>Needs your answer</span>}</dt>
        <dd className="flex items-center gap-2">
          <input type="number" inputMode="numeric" min={1} max={600} value={d.est_min} aria-label={`${item.title}: minutes`}
            onChange={(e) => setD((x) => ({ ...x, est_min: e.target.value }))} className={`${inputBase} w-24`} />
          <span className="text-xs text-[var(--muted)]">minutes</span>
        </dd>
        {d.kind === "practice" && (
          <>
            <dt className="flex items-center gap-1.5 pt-2 text-xs text-[var(--muted)]">Counts as a routine{ask("target_days") && <span className={`${chip} ${TONE.q} px-2 text-[10px]`}>Needs your answer</span>}</dt>
            <dd className="flex items-center gap-2">
              <input type="number" inputMode="numeric" min={1} max={365} value={d.spec.target_days ?? ""} aria-label={`${item.title}: days in a row`}
                onChange={(e) => { const n = parseInt(e.target.value, 10); setSpec("target_days", n >= 1 && n <= 365 ? n : undefined); }} className={`${inputBase} w-24`} />
              <span className="text-xs text-[var(--muted)]">days in a row</span>
            </dd>
          </>
        )}
        {TEXT_FIELDS[d.kind].map(([k, l, ph]) => field(k, l, ph))}
      </dl>
      <div className="mt-3 flex gap-2">
        <button type="button" className={primary} disabled={busy} onClick={() => void done()}>{busy ? "Saving…" : "Done"}</button>
        <button type="button" className={secondary} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

function SharpenRow({ item, suggest }: { item: Item; suggest?: "must" | "maybe" }) {
  const [editing, setEditing] = useState(false);
  const chips = chipsFor(item);
  const was = item.idea_from && item.idea_from !== item.title ? item.idea_from : null;
  return (
    <li className={`rounded-xl border p-3 md:p-4 ${item.idea ? "border-dashed border-[var(--line-strong)] bg-[var(--bg)]" : openAsks(item).length ? "border-dashed border-[#E5C76B] bg-[#FFFCF2]" : "border-[var(--line)] bg-white"}`}
      aria-label={`Action: ${item.title}`}>
      {was && (
        <p className="text-xs text-[var(--muted)]">
          was: <s>{was}</s>{" "}
          <button type="button" className="underline hover:text-[var(--navy)]" onClick={() => void save(item.id, { title: was, idea_from: null })}>use my words</button>
        </p>
      )}
      <EditText value={item.title} label={`Action: ${item.title}`} wrap onSave={(v) => v.trim() && v.trim() !== item.title && void save(item.id, { title: v.trim() })}
        className="mt-0.5 w-full bg-transparent text-[15px] font-semibold leading-snug text-[var(--navy)] outline-none" />
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {chips.map((c) => (
          <button key={c.text} type="button" onClick={() => setEditing(true)} className={`${chip} ${TONE[c.tone]} text-left`}>{c.text}</button>
        ))}
        <button type="button" onClick={() => setEditing((e) => !e)} aria-expanded={editing}
          className={`${chip} border border-dashed border-[var(--line-strong)] font-medium text-[var(--muted)] hover:text-[var(--navy)]`}>
          {chips.length ? "Edit details" : "+ Details"}
        </button>
        <span className="ml-auto flex items-center gap-2">
          {item.idea && suggest && <span className="text-[11px] text-[var(--muted)]">Helm: {suggest === "must" ? "Must" : "Maybe"}</span>}
          <MustMaybe item={item} />
        </span>
      </div>
      {editing && <ActionDetails item={item} onClose={() => setEditing(false)} />}
    </li>
  );
}

/** Turn each idea into an action, then call it Must or Maybe. Helm drafts the rewrite; every line stays his to edit. */
export function SharpenStep({ project, items, onNext }: {
  project: Pick<Project, "id">;
  items: Item[];
  onNext: () => void;
}) {
  const live = items.filter(open);
  const rows = [...live.filter((i) => i.idea), ...live.filter((i) => !i.idea && !i.maybe), ...live.filter((i) => !i.idea && i.maybe)];
  const raw = live.filter((i) => i.idea && !i.idea_from).slice(0, 15);
  const undecided = live.filter((i) => i.idea);
  const [busy, setBusy] = useState(false);
  const [suggest, setSuggest] = useState<Record<string, "must" | "maybe">>({});

  async function sharpen() {
    setBusy(true);
    try {
      const drafts: SharpenDraft[] = await sharpenIdeas(project.id, raw.map((i) => i.id));
      const byId = new Map(items.map((i) => [i.id, i]));
      for (const a of drafts) {
        const was = byId.get(a.id);
        if (!was) continue;
        await save(a.id, {
          title: a.title, idea_from: was.idea_from || was.title, spec: { ...(was.spec ?? {}), ...a.spec, ...(a.at ? { at: a.at } : {}) },
          repeat: a.repeat, repeat_days: a.repeat_days, est_min: a.minutes ?? was.est_min,
        });
      }
      setSuggest((cur) => ({ ...cur, ...Object.fromEntries(drafts.map((a) => [a.id, a.suggest])) }));
      changed();
    } catch { /* error shown */ }
    setBusy(false);
  }

  return (
    <section aria-labelledby="plan-sharpen" className={card}>
      <div id="plan-sharpen"><StepHead n={4} title="Sharpen">Turn each idea into an action, then call it Must or Maybe</StepHead></div>
      <p className="mt-1.5 text-sm text-[var(--muted)]">Not everything has to happen to reach the result. Musts get scheduled. Maybes wait for your Weekly Review.</p>
      {raw.length > 0 && (
        <div className={`${helmBox} mt-3 flex flex-wrap items-center justify-between gap-2`}>
          <p className="text-sm text-[var(--navy)]">Helm can rewrite {raw.length === 1 ? "this idea" : `these ${raw.length} ideas`} as actions. Anything it can&apos;t know, it asks.</p>
          <button type="button" className={primary} disabled={busy} onClick={() => void sharpen()}>
            {busy ? <><HelmWheel /> Sharpening…</> : `✦ Sharpen ${raw.length === 1 ? "it" : `all ${raw.length}`} with Helm`}
          </button>
        </div>
      )}
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--muted)]">No ideas yet. Capture some in step 3 first.</p>
      ) : (
        <ul className="mt-3 space-y-2" aria-label="Actions to sharpen">
          {rows.map((i) => <SharpenRow key={i.id} item={i} suggest={suggest[i.id]} />)}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--muted)]">
          {undecided.length ? `${undecided.length} not decided yet: ${undecided.slice(0, 3).map((i) => i.title).join(", ")}${undecided.length > 3 ? "…" : ""}` : "Every idea is a Must or a Maybe."}
        </p>
        <button type="button" className={primary} disabled={!live.some((i) => !i.idea)} onClick={onNext}>Next: group and order →</button>
      </div>
    </section>
  );
}

// --- Step 5: Group & order ------------------------------------------------------------------------------------

type Group = ChunkOrder & { key: string };
const UNGROUPED = "";

/** Like with like (these are the parts), then the parts in order. Nothing saves until "Save groups". */
export function GroupStep({ project, items, onNext }: {
  project: Pick<Project, "id" | "chunk_order">;
  items: Item[];
  onNext: () => void;
}) {
  const decided = useMemo(() => items.filter((i) => open(i) && !i.idea), [items]);
  const [groups, setGroups] = useState<Group[]>(() => partsOf(project, decided).map((p, n) => ({ ...p, key: `g${n}` })));
  const [where, setWhere] = useState<Record<string, string>>(() =>
    Object.fromEntries(decided.map((i) => [i.id, i.chunk && partsOf(project, decided).some((p) => p.name === i.chunk) ? i.chunk : UNGROUPED])));
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const touch = () => setDirty(true);
  // An action added after this step opened starts ungrouped.
  const place = (i: Item) => where[i.id] ?? (i.chunk && groups.some((g) => g.name === i.chunk) ? i.chunk : UNGROUPED);

  async function ask() {
    setAsking(true);
    try {
      const plan = await groupIdeas(project.id);
      const saved = new Map((project.chunk_order ?? []).map((p) => [p.name.toLowerCase(), p]));
      setGroups(plan.groups.map((g, n) => ({ ...saved.get(g.name.toLowerCase()), name: g.name, why: g.why, key: `h${n}-${Date.now()}` })));
      setWhere(Object.fromEntries(plan.groups.flatMap((g) => g.ids.map((id) => [id, g.name]))));
      setNote(plan.note);
      touch();
    } catch { /* error shown */ }
    setAsking(false);
  }

  function move(n: number, by: -1 | 1) {
    const to = n + by;
    if (to < 0 || to >= groups.length) return;
    const next = [...groups];
    [next[n], next[to]] = [next[to], next[n]];
    setGroups(next);
    touch();
  }
  function rename(n: number, name: string) {
    const old = groups[n].name;
    setGroups((cur) => cur.map((g, i) => (i === n ? { ...g, name } : g)));
    setWhere((cur) => Object.fromEntries(Object.entries(cur).map(([id, g]) => [id, g === old ? name : g])));
    touch();
  }
  function removeGroup(n: number) {
    const old = groups[n].name;
    setGroups((cur) => cur.filter((_, i) => i !== n));
    setWhere((cur) => Object.fromEntries(Object.entries(cur).map(([id, g]) => [id, g === old ? UNGROUPED : g])));
    touch();
  }
  function put(id: string, group: string) {
    setWhere((cur) => ({ ...cur, [id]: group }));
    touch();
  }
  function addGroup() {
    const name = newName.trim().slice(0, 80);
    if (!name || groups.some((g) => g.name.toLowerCase() === name.toLowerCase())) return;
    setGroups((cur) => [...cur, { name, key: `n${Date.now()}` }]);
    setNewName("");
    touch();
  }

  const names = groups.map((g) => g.name.trim().toLowerCase());
  const dupes = names.some((n, i) => !n || names.indexOf(n) !== i);

  async function saveAll() {
    if (dupes) return;
    setSaving(true);
    let ok = true;
    const byGroup = new Map<string, string[]>();
    for (const i of decided) {
      const g = place(i).trim();
      if ((i.chunk ?? "") === g) continue;
      byGroup.set(g, [...(byGroup.get(g) ?? []), i.id]);
    }
    for (const [g, ids] of byGroup) ok = ok && (await mutate(db().from("items").update({ chunk: g || null, seq: null, waits_on: null }).in("id", ids)));
    const kept = groups.map((g) => g.name.trim());
    const order: ChunkOrder[] = groups.map(({ key: _key, ...g }, n) => {
      const waits = (g.waits_on ?? []).filter((w) => kept.slice(0, n).includes(w));
      const out: ChunkOrder = { ...g, name: g.name.trim(), why: g.why ?? "" };
      if (waits.length) out.waits_on = waits; else delete out.waits_on;
      return out;
    });
    ok = ok && (await mutate(db().from("projects").update({ chunk_order: order }).eq("id", project.id)));
    setSaving(false);
    if (ok) { setDirty(false); onNext(); }
  }

  const ungrouped = decided.filter((i) => place(i) === UNGROUPED);
  const column = (g: string) => decided.filter((i) => place(i) === g);
  const choices = groups.map((g) => g.name);

  const card2 = (i: Item) => (
    <li key={i.id} draggable onDragStart={() => setDragging(i.id)} onDragEnd={() => setDragging(null)}
      className={`flex items-center gap-2 rounded-lg border bg-white px-2.5 py-1.5 text-sm ${i.maybe ? "border-dashed border-[var(--line-strong)] text-[var(--muted)]" : "border-[var(--line)] text-[var(--navy)]"}`}>
      <span aria-hidden="true" className="hidden cursor-grab text-[var(--line-strong)] md:inline">⋮⋮</span>
      <span className="min-w-0 flex-1">{i.title}{i.maybe && <span className="text-[11px]"> · maybe</span>}</span>
      <select value={place(i)} aria-label={`Group for ${i.title}`} onChange={(e) => put(i.id, e.target.value)}
        className="max-w-28 shrink-0 rounded-md border border-[var(--line)] bg-white px-1 py-1 text-[11px] text-[var(--muted)] outline-none">
        <option value={UNGROUPED}>Not grouped</option>
        {choices.map((c) => <option key={c} value={c}>{c || "(unnamed)"}</option>)}
      </select>
    </li>
  );

  const drop = (g: string) => ({
    onDragOver: (e: React.DragEvent) => { if (dragging) e.preventDefault(); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); if (dragging) put(dragging, g); setDragging(null); },
  });

  return (
    <section aria-labelledby="plan-group" className={card}>
      <div id="plan-group"><StepHead n={5} title="Group & order">Put like with like (these are the parts), then put the parts in order</StepHead></div>
      {(asking || note) && (
        <div className={`${helmBox} mt-3`}>
          {asking ? <p className="flex items-center gap-2 text-sm text-[var(--navy)]"><HelmWheel /> Grouping…</p> : <p className="text-sm leading-relaxed text-[var(--navy)]">{note}</p>}
        </div>
      )}
      {ungrouped.length > 0 && (
        <div className="mt-3 rounded-xl border border-dashed border-[var(--line-strong)] p-3" {...drop(UNGROUPED)} aria-label="Not grouped yet">
          <p className="mb-1.5 text-xs font-bold text-[var(--muted)]">Not grouped yet ({ungrouped.length})</p>
          <ul className="space-y-1.5">{ungrouped.map((i) => card2(i))}</ul>
        </div>
      )}
      <ol className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3" aria-label="Groups in order">
        {groups.map((g, n) => (
          <li key={g.key} className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3" {...drop(g.name)} aria-label={`Group ${n + 1}: ${g.name}`}>
            <div className="flex items-center gap-1.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-[var(--navy)] text-[11px] font-bold text-white">{n + 1}</span>
              <input value={g.name} maxLength={80} aria-label={`Group ${n + 1} name`} onChange={(e) => rename(n, e.target.value)}
                className="min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-sm font-bold text-[var(--navy)] outline-none focus:ring-1 focus:ring-[var(--primary)]" />
              <button type="button" onClick={() => move(n, -1)} disabled={n === 0} aria-label={`Move ${g.name} earlier`}
                className="grid size-7 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-muted)] disabled:opacity-25"><ArrowUp className="size-4" aria-hidden="true" /></button>
              <button type="button" onClick={() => move(n, 1)} disabled={n === groups.length - 1} aria-label={`Move ${g.name} later`}
                className="grid size-7 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-muted)] disabled:opacity-25"><ArrowDown className="size-4" aria-hidden="true" /></button>
              <button type="button" onClick={() => removeGroup(n)} aria-label={`Remove group ${g.name}`} title="Its actions go back to Not grouped"
                className="grid size-7 place-items-center rounded-md text-[var(--muted)] hover:text-[var(--danger)]"><X className="size-4" aria-hidden="true" /></button>
            </div>
            <input value={g.why ?? ""} maxLength={200} aria-label={`Why ${g.name} comes here`} placeholder="Why it comes here (optional)"
              onChange={(e) => { setGroups((cur) => cur.map((x, i) => (i === n ? { ...x, why: e.target.value } : x))); touch(); }}
              className="mt-1 w-full bg-transparent px-1 text-xs text-[var(--muted)] outline-none placeholder:text-[var(--line-strong)]" />
            <ul className="mt-2 space-y-1.5">
              {column(g.name).map((i) => card2(i))}
              {column(g.name).length === 0 && <li className="px-1 text-xs text-[var(--muted)]">Empty. Move actions here.</li>}
            </ul>
          </li>
        ))}
        <li className="rounded-xl border border-dashed border-[var(--line-strong)] p-3">
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); addGroup(); }}>
            <Plus className="size-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
            <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={80} placeholder="Add a group" aria-label="Add a group"
              className="min-h-9 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:font-medium placeholder:text-[var(--primary)] md:text-sm" />
            {newName.trim() && <button className={primary}>Add</button>}
          </form>
        </li>
      </ol>
      {dupes && <p role="alert" className="mt-2 text-xs font-medium text-[var(--danger)]">Every group needs its own name.</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--muted)]">{dirty ? "Not saved yet." : "Drag an action between groups on a Mac, or pick its group."}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} disabled={asking || decided.length === 0} onClick={() => void ask()}>
            {asking ? <><HelmWheel /> Grouping…</> : groups.length ? "✦ Regroup with Helm" : "✦ Suggest groups"}
          </button>
          <button type="button" className={primary} disabled={saving || asking || dupes || !groups.length} onClick={() => void saveAll()}>
            {saving ? "Saving…" : dirty ? "Save groups → schedule" : "Next: schedule the musts →"}
          </button>
        </div>
      </div>
    </section>
  );
}

// --- Step 6: Schedule the musts -------------------------------------------------------------------------------

const weekday = (iso: string) => new Date(`${iso}T12:00:00`).getDay();
const nextWorkday = (iso: string) => { let d = iso; while ([0, 6].includes(weekday(d))) d = addDays(d, 1); return d; };

/**
 * Dates for the unscheduled Musts, in plan order, spread from tomorrow to the by-when date (four weeks out when
 * there is none), on weekdays. Practices and rhythms start tomorrow, since they repeat.
 */
export function proposeDates(musts: Item[], by: string | null, from = today()): Record<string, string> {
  const start = nextWorkday(addDays(from, 1));
  const end = by && by > start ? by : addDays(start, 28);
  const once = musts.filter((i) => i.repeat === "never");
  const span = Math.max(0, Math.round((new Date(`${end}T12:00:00`).getTime() - new Date(`${start}T12:00:00`).getTime()) / 86400000));
  // Leave the last fifth of the runway free, so the result isn't planned for its final day.
  const step = once.length > 1 ? Math.floor((span * 0.8) / (once.length - 1)) : 0;
  const out: Record<string, string> = {};
  musts.forEach((i) => { if (i.repeat !== "never") out[i.id] = start; });
  once.forEach((i, n) => { out[i.id] = nextWorkday(addDays(start, n * step)); });
  return out;
}

const CADENCE: Partial<Record<Repeat, "daily" | "weekdays" | "days" | "weekly">> = { daily: "daily", weekdays: "weekdays", days: "days", weekly: "weekly" };

/** The Musts get dates in plan order; then the plan itself, to tick off. Maybes wait for Weekly Review. */
export function ScheduleStep({ project, items, milestones, result }: {
  project: Pick<Project, "id" | "area_id" | "chunk_order" | "finish_date">;
  items: Item[];
  milestones: Milestone[];
  /** The project's result, a new Discipline's "why". */
  result: string;
}) {
  const decided = items.filter((i) => !i.idea);
  const plan = orderPlan(decided.filter(open), project.chunk_order);
  const todo = plan.chunks.flatMap((c) => c.items).filter((i) => open(i) && isMust(i) && !scheduled(i));
  const [dates, setDates] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [making, setMaking] = useState<string | null>(null);
  const maybes = decided.filter((i) => open(i) && i.maybe).length;

  async function scheduleAll() {
    setBusy(true);
    for (const i of todo) if (dates[i.id]) await save(i.id, { due_date: dates[i.id], due_time: i.spec?.at ?? null, due_window: null, someday: false });
    setDates({});
    changed();
    setBusy(false);
  }

  async function makeDiscipline(i: Item) {
    const cadence = CADENCE[i.repeat];
    if (!cadence) return;
    setMaking(i.id);
    const { data, error } = await db().from("disciplines").insert({
      name: i.title.slice(0, 120), area_id: project.area_id, project_id: project.id, icon: "flame",
      cadence, days: cadence === "days" ? i.repeat_days : null, times_per_week: cadence === "weekly" ? 1 : null,
      smallest: i.spec?.smallest?.slice(0, 200) || null, why: result.slice(0, 2000) || null, target_days: i.spec?.target_days ?? null,
      start_date: today(), sort: Date.now() % 1_000_000_000,
    }).select("id").single();
    setMaking(null);
    if (error || !data) return showError(error?.message ?? "Couldn't make the discipline");
    await save(i.id, { spec: { ...(i.spec ?? {}), discipline_id: data.id } });
    changed();
  }

  const proposed = Object.keys(dates).length > 0;
  const count = todo.filter((i) => dates[i.id]).length;

  return (
    <section aria-labelledby="plan-schedule" className={card}>
      <div id="plan-schedule"><StepHead n={6} title="Schedule the musts">{project.finish_date ? "In order, before your by-when date" : "In order"}</StepHead></div>
      {todo.length > 0 && (
        <div className="mt-3 rounded-xl border border-[var(--line)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-[var(--navy)]">{todo.length} Must{todo.length === 1 ? "" : "s"} without a date</p>
            {!proposed && <button type="button" className={secondary} onClick={() => setDates(proposeDates(todo, project.finish_date))}>Suggest dates</button>}
          </div>
          <ul className="mt-2 divide-y divide-[var(--line)]" aria-label="Musts to schedule">
            {todo.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2 py-2">
                <div className="min-w-0 flex-1 basis-56 text-sm text-[var(--navy)]">
                  {i.title}
                  <span className="block text-xs text-[var(--muted)]">{[i.chunk, repeatLabel(i) && `repeats ${repeatLabel(i).toLowerCase()}`, i.est_min && `${i.est_min} min`].filter(Boolean).join(" · ")}</span>
                </div>
                {i.spec?.kind === "practice" && CADENCE[i.repeat] && (
                  <button type="button" className={secondary} disabled={making === i.id} onClick={() => void makeDiscipline(i)} title="Track it as a streak on the hub instead of a dated task">
                    {making === i.id ? "Making it…" : "Make it a Discipline"}
                  </button>
                )}
                <input type="date" value={dates[i.id] ?? ""} min={today()} aria-label={`Date for ${i.title}`}
                  onChange={(e) => setDates((cur) => ({ ...cur, [i.id]: e.target.value }))} className={`${inputBase} w-auto`} />
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--muted)]">Nothing gets a date until you press Schedule. Repeating ones start on their date.</p>
            <button type="button" className={primary} disabled={busy || count === 0} onClick={() => void scheduleAll()}>
              {busy ? "Scheduling…" : `Schedule ${count || ""} must${count === 1 ? "" : "s"}`.replace("  ", " ")}
            </button>
          </div>
        </div>
      )}
      <div className="mt-4">
        <ProjectActionGroups project={project} items={decided} milestones={milestones} />
        <AddProjectAction project={project} />
      </div>
      {maybes > 0 && (
        <p className="mt-3 text-xs text-[var(--muted)]">
          {maybes} Maybe{maybes === 1 ? "" : "s"} on the shelf. They come up in <Link href="/review?step=5" className="underline">Weekly Review › Someday / Maybe</Link>, where you can make one a Must.
        </p>
      )}
    </section>
  );
}
