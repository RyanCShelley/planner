"use client";

import { useEffect, useMemo, useState } from "react";
import { FileUp, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Card, Chip } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { HELM_BUSY, HelmWorkingLabel } from "@/components/ui/helm-working";
import {
  addContextDoc, approveProfile, changed, deleteContextDoc, discardProfile, DOC_MAX, DOCS_BUDGET, INSTRUCTIONS_MAX,
  saveEditedProfile, saveInstructions, showError, updateContextDoc, useHelmContext, useTriageFeedback, useTriageProfiles,
} from "@/lib/data";
import { CaptureSettings } from "@/components/capture-settings";
import { ClaudeSettings } from "@/components/claude-settings";
import { TeamworkSettings } from "@/components/teamwork-settings";
import { refreshTriageProfile } from "@/lib/integrations";
import { beforeAfter, type Acceptance } from "@/lib/triage-stats";
import type { HelmContext, TriageProfile } from "@/lib/types";

const MIN_DECISIONS = 10; // PROFILE_MIN_DECISIONS in api/index.py

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

type Tab = "instructions" | "context" | "rules" | "capture" | "teamwork" | "claude";
const TABS = [["instructions", "Instructions"], ["context", "Context"], ["rules", "Filing rules"], ["capture", "Capture"], ["teamwork", "Teamwork"], ["claude", "Claude"]] as const;

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>("instructions");
  // /settings#rules (the Inbox banner) opens Filing rules.
  useEffect(() => {
    const h = window.location.hash.slice(1);
    if (h === "rules" || h === "context" || h === "instructions" || h === "capture" || h === "teamwork" || h === "claude") setTab(h);
  }, []);
  // On iPhone the section row scrolls; keep the open section in view.
  useEffect(() => {
    document.querySelector('[aria-label="Settings section"] [aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tab]);
  const pick = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, "", `#${t}`);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <header className="space-y-3">
        <div>
          <h1 className="text-2xl font-semibold leading-8 text-navy">Settings</h1>
          <p className="text-[13px] text-muted">What Helm knows about how you work. Every Helm AI feature reads it.</p>
        </div>
        {/* Six sections don't fit an iPhone width: the row scrolls sideways there. */}
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <Segmented label="Settings section" value={tab} options={TABS} onChange={pick} className="w-max" full={false} />
        </div>
      </header>
      {tab === "instructions" && <Instructions />}
      {tab === "context" && <ContextDocs />}
      {tab === "rules" && <FilingRules />}
      {tab === "capture" && <CaptureSettings />}
      {tab === "teamwork" && <TeamworkSettings />}
      {tab === "claude" && <ClaudeSettings />}
    </div>
  );
}

function Instructions() {
  const { instructions, loading } = useHelmContext();
  const [body, setBody] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const value = body ?? instructions?.body ?? "";
  const dirty = body !== null && body !== (instructions?.body ?? "");

  async function save() {
    setSaving(true);
    try {
      if (await saveInstructions(instructions, value)) {
        setBody(null);
        setSaved(true);
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) return null;
  return (
    <section aria-labelledby="instructions" className="space-y-3">
      <div className="max-w-xl">
        <h2 id="instructions" className="text-lg font-semibold text-navy">Instructions for Helm</h2>
        <p className="text-[13px] leading-5 text-muted">
          Your standing rules, in your own words. Organize, Chunk, Ask Helm, voice cleanup and filing-rule drafts all read them first.
        </p>
      </div>
      <Card className="space-y-3 p-4">
        <textarea aria-label="Instructions for Helm" value={value} maxLength={INSTRUCTIONS_MAX} rows={12}
          onChange={(e) => { setBody(e.target.value); setSaved(false); }}
          placeholder={"For example:\n- My week starts on Sunday. Sunday is for Faith and Family, not work.\n- Anything for a client goes under Field & Function.\n- Keep task titles short and start them with a verb.\n- I am a bad judge of time: round estimates up."}
          className="field-sizing-content min-h-60 w-full resize-y rounded-[var(--radius-control)] border border-line bg-white px-3 py-2 text-base leading-6 text-navy md:text-[14px]" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs tabular-nums text-muted">{value.length.toLocaleString()} / {INSTRUCTIONS_MAX.toLocaleString()} characters</span>
          <div className="flex items-center gap-3">
            {saved && !dirty && <span role="status" className="text-xs font-medium text-success">Saved</span>}
            <Button size="sm" onClick={save} disabled={saving || !dirty}>Save instructions</Button>
          </div>
        </div>
      </Card>
    </section>
  );
}

function ContextDocs() {
  const { docs, loading } = useHelmContext();
  const [adding, setAdding] = useState<{ title: string; body: string } | null>(null);
  const used = docs.filter((d) => d.enabled).reduce((n, d) => n + d.body.trim().length, 0);

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.(md|markdown|txt)$/i.test(file.name) && !file.type.startsWith("text/")) {
      showError("Helm can read .md and .txt files. For a PDF or Word doc, copy the text and use Paste text.");
      return;
    }
    const text = await file.text();
    if (text.length > DOC_MAX) showError(`${file.name} is longer than ${DOC_MAX.toLocaleString()} characters; Helm kept the first part. Review it before saving.`);
    setAdding({ title: file.name.replace(/\.[^.]+$/, ""), body: text.slice(0, DOC_MAX) });
  }

  async function saveNew() {
    const draft = adding;
    if (!draft || !draft.body.trim()) return;
    // Close only the draft that was saved: a new one opened while saving (Paste text) stays open.
    if (await addContextDoc(draft.title.trim() || "Untitled", draft.body)) setAdding((current) => (current === draft ? null : current));
  }

  if (loading) return null;
  return (
    <section aria-labelledby="context" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <h2 id="context" className="text-lg font-semibold text-navy">Context</h2>
          <p className="text-[13px] leading-5 text-muted">
            Background Helm should know: your life plan, role descriptions, how a client relationship works. Helm reads it as reference, not as instructions.
          </p>
        </div>
        <div className="flex gap-2">
          <label className={`${"inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-white px-3 text-[13px] font-medium text-navy hover:bg-surface-muted focus-within:outline-2 focus-within:outline-primary"}`}>
            <FileUp className="size-4" aria-hidden="true" />Upload file
            <input type="file" accept=".md,.markdown,.txt,text/plain,text/markdown" onChange={upload} className="sr-only" aria-label="Upload a context file" />
          </label>
          <Button size="sm" variant="secondary" onClick={() => setAdding({ title: "", body: "" })}><Plus className="size-4" aria-hidden="true" />Paste text</Button>
        </div>
      </div>

      <p className={`text-xs tabular-nums ${used > DOCS_BUDGET ? "font-medium text-danger" : "text-muted"}`}>
        Helm reads {Math.min(used, DOCS_BUDGET).toLocaleString()} of {DOCS_BUDGET.toLocaleString()} characters of context on each request.
        {used > DOCS_BUDGET && " The rest is cut off: switch off docs Helm doesn't need, or shorten them."}
      </p>

      {adding && (
        <Card className="space-y-3 p-4" data-testid="new-doc">
          <input aria-label="Title" value={adding.title} maxLength={120} placeholder="Title, e.g. Life plan"
            onChange={(e) => setAdding({ ...adding, title: e.target.value })}
            className="h-10 w-full rounded-[var(--radius-control)] border border-line bg-white px-3 text-base font-medium text-navy md:text-[14px]" />
          <textarea aria-label="Text" value={adding.body} maxLength={DOC_MAX} rows={8}
            onChange={(e) => setAdding({ ...adding, body: e.target.value })}
            className="field-sizing-content min-h-40 w-full resize-y rounded-[var(--radius-control)] border border-line bg-white px-3 py-2 text-base leading-6 text-navy md:text-[14px]" />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setAdding(null)}>Cancel</Button>
            <Button size="sm" onClick={saveNew} disabled={!adding.body.trim()}>Add to context</Button>
          </div>
        </Card>
      )}

      {docs.length === 0 && !adding ? (
        <Card className="p-4 text-[13px] text-muted">No context yet. Upload a .md or .txt file, or paste text.</Card>
      ) : (
        <div className="space-y-2">{docs.map((d) => <DocRow key={d.id} doc={d} />)}</div>
      )}
    </section>
  );
}

function DocRow({ doc }: { doc: HelmContext }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState(doc.body);
  const [title, setTitle] = useState(doc.title);
  const [enabled, setEnabled] = useState(doc.enabled);
  const dirty = body !== doc.body || title !== doc.title;
  return (
    <Card className="p-3" data-testid="context-doc">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-[14px] font-semibold text-navy">{doc.title || "Untitled"}</span>
          <span className="text-xs text-muted">{doc.body.length.toLocaleString()} characters · updated {fmtDate(doc.updated_at)}</span>
        </button>
        <label className="flex shrink-0 items-center gap-2 text-xs font-medium text-navy">
          <input type="checkbox" checked={enabled}
            onChange={(e) => { setEnabled(e.target.checked); void updateContextDoc(doc.id, { enabled: e.target.checked }); }}
            aria-label={`Helm reads ${doc.title || "Untitled"}`} className="size-4 accent-[var(--primary)]" />
          Helm reads it
        </label>
        <IconButton size="sm" aria-label={`Delete ${doc.title || "Untitled"}`} onClick={() => deleteContextDoc(doc.id)}>
          <Trash2 className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
      {open && (
        <div className="mt-3 space-y-2 border-t border-line pt-3">
          <input aria-label="Title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)}
            className="h-10 w-full rounded-[var(--radius-control)] border border-line bg-white px-3 text-base font-medium text-navy md:text-[14px]" />
          <textarea aria-label="Text" value={body} maxLength={DOC_MAX} rows={8} onChange={(e) => setBody(e.target.value)}
            className="field-sizing-content min-h-40 w-full resize-y rounded-[var(--radius-control)] border border-line bg-white px-3 py-2 text-base leading-6 text-navy md:text-[14px]" />
          <div className="flex justify-end">
            <Button size="sm" disabled={!dirty} onClick={() => updateContextDoc(doc.id, { title, body })}>Save changes</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function FilingRules() {
  const { profiles, loading } = useTriageProfiles();
  const { feedback } = useTriageFeedback();
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(false);

  const draft = profiles.find((p) => p.status === "draft") ?? null;
  const current = profiles.find((p) => p.status === "approved") ?? null;
  const latestVersion = profiles[0]?.version ?? 0;
  const firstApprovedAt = useMemo(
    () => profiles.filter((p) => p.approved_at).map((p) => p.approved_at!).sort()[0] ?? null,
    [profiles],
  );
  const stats = useMemo(() => beforeAfter(feedback, firstApprovedAt), [feedback, firstApprovedAt]);
  const past = profiles.filter((p) => p.id !== draft?.id && p.id !== current?.id);
  const tooFew = feedback.length < MIN_DECISIONS;

  async function refresh() {
    setRefreshing(true);
    try {
      await refreshTriageProfile();
      changed();
    } catch (e) {
      showError(e instanceof Error ? e.message : "Helm couldn't refresh its rules.");
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <section aria-labelledby="filing-rules" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <h2 id="filing-rules" className="text-lg font-semibold text-navy">How Helm files your Inbox</h2>
          <p className="text-[13px] leading-5 text-muted">
            Helm watches what you change when you apply its suggestions and drafts filing rules from it each week.
            Rules only guide Organize after you approve them.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={refresh} disabled={refreshing || tooFew} className={HELM_BUSY}>
          {refreshing ? <HelmWorkingLabel label="Reading your choices…" /> : (<><RefreshCw className="size-4" aria-hidden="true" />Refresh rules</>)}
        </Button>
      </div>
      {tooFew && (
        <p className="text-[13px] text-muted">
          Helm needs {MIN_DECISIONS} filed items to learn from. It has {feedback.length} so far.
        </p>
      )}

      {feedback.length > 0 && <AccuracyCard before={stats.before} after={stats.after} />}

      {draft && <DraftCard key={draft.id} draft={draft} />}

      {loading ? null : current ? (
        editing ? (
          <Card className="p-4">
            <RuleEditor
              title={`Editing your rules (v${current.version})`}
              initial={current.rules}
              saveLabel="Save as new version"
              onSave={async (rules) => { if (await saveEditedProfile(latestVersion, rules)) setEditing(false); }}
              onCancel={() => setEditing(false)}
            />
          </Card>
        ) : (
          <Card className="p-4" data-testid="current-rules">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-semibold text-navy">Rules Helm follows</h3>
                <Chip tone="success">v{current.version} · approved {fmtDate(current.approved_at ?? current.created_at)}</Chip>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>Edit</Button>
            </div>
            <RuleList rules={current.rules} />
          </Card>
        )
      ) : (
        !draft && (editing ? (
          <Card className="p-4">
            <RuleEditor
              title="Write your rules"
              subtitle="One line per rule, in your own words. For example: Church music emails → Faith · Sunday Music · 15 min."
              initial={[""]}
              saveLabel="Save rules"
              onSave={async (rules) => { if (await saveEditedProfile(latestVersion, rules)) setEditing(false); }}
              onCancel={() => setEditing(false)}
            />
          </Card>
        ) : (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="max-w-md text-[13px] text-muted">
              No rules yet. Write your own to start; Helm will suggest more from your choices for you to approve.
              Until then, Organize uses your most similar past choices.
            </p>
            <Button size="sm" onClick={() => setEditing(true)}>Write your rules</Button>
          </Card>
        ))
      )}

      {past.length > 0 && (
        <details className="group rounded-[var(--radius-card)] border border-line bg-white">
          <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-navy">Earlier versions ({past.length})</summary>
          <div className="space-y-4 border-t border-line px-4 py-3">
            {past.map((p) => (
              <div key={p.id}>
                <p className="mb-1 text-xs font-medium text-muted">
                  v{p.version} · {fmtDate(p.created_at)} · {p.status === "discarded" ? "discarded" : p.source === "edited" ? "your edit" : `from ${p.decisions} decisions`}
                </p>
                <RuleList rules={p.rules} muted />
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function AccuracyCard({ before, after }: { before: Acceptance; after: Acceptance | null }) {
  const row = (label: string, a: Acceptance) => (
    <div className="grid grid-cols-[1fr_repeat(4,minmax(0,auto))] items-baseline gap-x-4 gap-y-1 text-[13px] max-sm:grid-cols-2">
      <span className="font-medium text-navy max-sm:col-span-2">{label} <span className="font-normal text-muted">· {a.n} items</span></span>
      <Stat label="As guessed" value={a.untouched} />
      <Stat label="Area" value={a.area} />
      <Stat label="Project or goal" value={a.target} />
      <Stat label="Duration" value={a.duration} />
    </div>
  );
  return (
    <Card className="space-y-3 p-4" aria-label="Organize accuracy">
      <h3 className="text-[15px] font-semibold text-navy">How often Helm guesses right</h3>
      {after ? (
        <>
          {row("Since you approved rules", after)}
          {row("Before rules", before)}
        </>
      ) : (
        row("All filed items", before)
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <span className="whitespace-nowrap text-muted">
      {label} <span className="font-semibold tabular-nums text-navy">{value}%</span>
    </span>
  );
}

function RuleList({ rules, muted }: { rules: string[]; muted?: boolean }) {
  return (
    <ul className={`space-y-1.5 text-[14px] leading-5 ${muted ? "text-muted" : "text-navy"}`}>
      {rules.map((r, i) => (
        <li key={i} className="flex gap-2"><span aria-hidden="true" className="text-muted">•</span><span className="min-w-0 break-words">{r}</span></li>
      ))}
    </ul>
  );
}

function DraftCard({ draft }: { draft: TriageProfile }) {
  return (
    <Card className="border-primary/40 bg-primary-soft/40 p-4" data-testid="draft-rules">
      <RuleEditor
        title="New rules to review"
        subtitle={`Helm drafted v${draft.version} from your last ${draft.decisions} decisions on ${fmtDate(draft.created_at)}. Change or remove anything that isn't how you work, then approve.`}
        initial={draft.rules}
        saveLabel="Approve rules"
        onSave={(rules) => approveProfile(draft, rules)}
        cancelLabel="Discard"
        onCancel={() => discardProfile(draft)}
      />
    </Card>
  );
}

function RuleEditor({ title, subtitle, initial, saveLabel, onSave, cancelLabel = "Cancel", onCancel }: {
  title: string;
  subtitle?: string;
  initial: string[];
  saveLabel: string;
  onSave: (rules: string[]) => unknown;
  cancelLabel?: string;
  onCancel: () => unknown;
}) {
  const [rules, setRules] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (i: number, v: string) => setRules((rs) => rs.map((r, j) => (j === i ? v : r)));

  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-[15px] font-semibold text-navy">{title}</h3>
        {subtitle && <p className="text-[13px] leading-5 text-muted">{subtitle}</p>}
      </div>
      <ol className="space-y-2">
        {rules.map((r, i) => (
          <li key={i} className="flex items-start gap-1">
            <textarea aria-label={`Rule ${i + 1}`} value={r} rows={1} maxLength={300} onChange={(e) => set(i, e.target.value)}
              className="field-sizing-content min-h-10 w-full resize-none rounded-[var(--radius-control)] border border-line bg-white px-3 py-2 text-base leading-5 text-navy md:text-[14px]" />
            <IconButton size="sm" aria-label={`Remove rule ${i + 1}`} onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))}>
              <Trash2 className="size-4" aria-hidden="true" />
            </IconButton>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={() => setRules((rs) => [...rs, ""])} disabled={rules.length >= 40}>
          <Plus className="size-4" aria-hidden="true" />Add rule
        </Button>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => onCancel()} disabled={saving}>{cancelLabel}</Button>
          <Button size="sm" disabled={saving || !rules.some((r) => r.trim())}
            onClick={async () => { setSaving(true); try { await onSave(rules); } finally { setSaving(false); } }}>
            {saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
