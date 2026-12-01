"use client";

import { useMemo, useState } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Card, Chip } from "@/components/ui/card";
import { HELM_BUSY, HelmWorkingLabel } from "@/components/ui/helm-working";
import { approveProfile, changed, discardProfile, saveEditedProfile, showError, useTriageFeedback, useTriageProfiles } from "@/lib/data";
import { refreshTriageProfile } from "@/lib/integrations";
import { beforeAfter, type Acceptance } from "@/lib/triage-stats";
import type { TriageProfile } from "@/lib/types";

const MIN_DECISIONS = 10; // PROFILE_MIN_DECISIONS in api/index.py

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

export default function SettingsPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold leading-8 text-navy">Settings</h1>
        <p className="text-[13px] text-muted">How Helm works for you.</p>
      </header>
      <FilingRules />
    </div>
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
