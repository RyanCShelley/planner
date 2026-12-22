"use client";

import { useEffect, useState } from "react";
import { FileUp, Plus, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import {
  addContextDoc, deleteContextDoc, DOC_MAX, DOCS_BUDGET, INSTRUCTIONS_MAX,
  saveInstructions, showError, updateContextDoc, useHelmContext,
} from "@/lib/data";
import { CaptureSettings } from "@/components/capture-settings";
import { AboutMe } from "@/components/about-me";
import { ClaudeSettings } from "@/components/claude-settings";
import { TeamworkSettings } from "@/components/teamwork-settings";
import { GoogleCalendarSettings } from "@/components/google-calendar-settings";
import { AiModelSettings } from "@/components/ai-model-settings";
import { PromptSettings } from "@/components/prompt-settings";
import { DaysOffManager } from "@/components/wrap/days-off-sheet";
import type { HelmContext } from "@/lib/types";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

type Tab = "about" | "capture" | "teamwork" | "claude";
const TABS = [["about", "About me"], ["capture", "Capture"], ["teamwork", "Connections"], ["claude", "Claude"]] as const;

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>("about");
  // /settings#teamwork etc. opens that section.
  useEffect(() => {
    const h = window.location.hash.slice(1);
    if (h === "context" || h === "instructions") setTab("about"); // the old tabs live in About me now
    else if (h === "connections" || h === "google" || h === "model" || h === "days-off") setTab("teamwork");
    else if (h === "about" || h === "capture" || h === "teamwork" || h === "claude") setTab(h);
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
    <div className="max-w-5xl space-y-6">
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
      {tab === "about" && <AboutMe><Instructions /><ContextDocs /></AboutMe>}
      {tab === "capture" && <CaptureSettings />}
      {tab === "teamwork" && (
        <div className="space-y-10">
          <AiModelSettings />
          <section id="days-off" aria-labelledby="days-off-heading" className="space-y-3">
            <h2 id="days-off-heading" className="text-base font-semibold text-navy">Days off &amp; daily reminders</h2>
            <Card className="space-y-4 p-4">
              <DaysOffManager />
              <PromptSettings />
            </Card>
          </section>
          <GoogleCalendarSettings />
          <TeamworkSettings />
        </div>
      )}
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
    <section aria-labelledby="instructions" className="space-y-3 pt-4">
      <div className="max-w-xl">
        <h3 id="instructions" className="text-base font-semibold text-navy">Instructions for Helm</h3>
        <p className="text-[13px] leading-5 text-muted">
          Your standing rules, in your own words. Ask Helm, voice cleanup and area filing all read them first.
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
  const [shown, setShown] = useState(false);
  const open = shown || !!adding;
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
    if (await addContextDoc(draft.title.trim() || "Untitled", draft.body)) {
      setShown(true);
      setAdding((current) => (current === draft ? null : current));
    }
  }

  if (loading) return null;
  return (
    <section aria-labelledby="context" className="space-y-3 pt-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <h3 id="context" className="text-base font-semibold text-navy">Reference documents</h3>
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

      {docs.length > 0 && <button type="button" onClick={() => setShown((v) => !v)} aria-expanded={open}
        className="text-xs font-medium text-primary hover:underline">
        {open ? "Hide documents" : `Show ${docs.length} document${docs.length === 1 ? "" : "s"} (${docs.filter((d) => d.enabled).length} read by Helm)`}
      </button>}

      {open && <>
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
      </>}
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
