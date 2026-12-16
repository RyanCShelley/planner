"use client";

import { Check, Copy, Sparkles } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HelmWheel } from "@/components/ui/helm-working";
import { chatGptPack, contextChars } from "@/lib/about";
import {
  ABOUT, approveAbout, dismissAboutDraft, saveAboutDraft, setAboutEnabled, useAbout, useHelmContext,
} from "@/lib/data";
import { draftAbout } from "@/lib/integrations";
import type { AboutSection, HelmContext } from "@/lib/types";

const CONTEXT_MAX = 8000;

/** About me: Helm drafts each section from what it has; only what he approves goes with an AI call. */
export function AboutMe({ children }: { children?: React.ReactNode }) {
  const { sections, loading } = useAbout();
  const { instructions } = useHelmContext();
  const [busy, setBusy] = useState<AboutSection | "all" | null>(null);

  async function draft(which?: AboutSection) {
    setBusy(which ?? "all");
    try {
      const drafts = await draftAbout(which ? [which] : undefined);
      for (const d of drafts) await saveAboutDraft(sections.get(d.section), d.section, d.body);
    } catch {
      // draftAbout already showed the error
    } finally {
      setBusy(null);
    }
  }

  const approved = (k: AboutSection) => {
    const r = sections.get(k);
    return r?.enabled && r.body.trim() ? r.body : undefined;
  };
  const texts = { who: approved("who"), matters: approved("matters"), work: approved("work"), lately: approved("lately"),
    instructions: instructions?.enabled ? instructions.body : undefined };
  const used = contextChars(texts);
  const none = !loading && ABOUT.every((s) => !sections.get(s.key)?.body && !sections.get(s.key)?.draft);

  return (
    <section aria-labelledby="about" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <h2 id="about" className="text-lg font-semibold text-navy">About me</h2>
          <p className="text-[13px] leading-5 text-muted">
            What every AI in Helm knows about you. Helm drafts it from your Life Plan, values, roles, settings and the notebooks it may read; you edit and approve. Drafts are never sent.
          </p>
        </div>
        <Button size="sm" variant={none ? "primary" : "secondary"} onClick={() => void draft()} disabled={busy !== null}>
          {busy === "all" ? <HelmWheel /> : <Sparkles className="size-4" aria-hidden="true" />}{none ? "Draft About me" : "Draft all again"}
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="space-y-3">
          {ABOUT.map((s) => (
            <AboutCard key={`${s.key}-${sections.get(s.key)?.drafted_at ?? ""}-${sections.get(s.key)?.approved_at ?? ""}`}
              section={s} row={sections.get(s.key)} busy={busy === s.key || busy === "all"} onDraft={() => void draft(s.key)} />
          ))}
          {children}
        </div>
        <div className="space-y-3">
          <Card className="p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Sent with each AI call</p>
            <p className="mt-1"><b className="text-xl text-navy">{used.toLocaleString()}</b> <span className="text-xs text-muted">of {CONTEXT_MAX.toLocaleString()} characters</span></p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted"><div className="h-full bg-primary" style={{ width: `${Math.min(100, (used / CONTEXT_MAX) * 100)}%` }} /></div>
            <p className="mt-2 text-xs leading-5 text-muted">Approved sections and your instructions. Notebooks are never sent whole, only through Lately.</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm font-semibold text-navy">Use with Claude</p>
            <p className="mt-1 text-xs leading-5 text-muted">Claude reads About me through the Helm connector (Settings › Claude). Nothing to copy.</p>
          </Card>
          <ChatGptPack texts={texts} />
        </div>
      </div>
    </section>
  );
}

function AboutCard({ section, row, busy, onDraft }: { section: (typeof ABOUT)[number]; row?: HelmContext; busy: boolean; onDraft: () => void }) {
  const hasDraft = !!row?.draft;
  const [text, setText] = useState(row?.draft ?? row?.body ?? "");
  const [editing, setEditing] = useState(false);
  const shown = hasDraft || editing;
  const status = hasDraft ? (row?.body ? "Helm has an update" : "Draft") : row?.body ? (row.enabled ? "Approved" : "Off") : "Empty";
  const tone = status === "Approved" ? "bg-success-bg text-success" : hasDraft ? "bg-[#FFF6DB] text-[#7A5B00]" : "bg-surface-muted text-muted";

  return (
    <Card role="group" aria-label={section.title} className="p-4">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-bold text-navy">{section.title}</h3>
        <span className={`ml-auto rounded px-1.5 py-0.5 text-[11px] font-semibold ${tone}`}>{status}</span>
      </div>
      {shown ? (
        <>
          {hasDraft && row?.body && <p className="mt-2 text-xs text-muted">Now: {row.body}</p>}
          <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label={`${section.title} text`} rows={4} maxLength={4000}
            className="mt-2 w-full rounded-lg border border-line p-2.5 text-sm leading-6 text-navy" />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={async () => { if (await approveAbout(row, section.key, text.trim())) setEditing(false); }} disabled={!text.trim()}>
              <Check className="size-4" aria-hidden="true" />Approve
            </Button>
            {hasDraft && row && <Button size="sm" variant="secondary" onClick={() => void dismissAboutDraft(row)}>{row.body ? "Keep mine" : "Discard"}</Button>}
            {!hasDraft && <Button size="sm" variant="secondary" onClick={() => { setText(row?.body ?? ""); setEditing(false); }}>Cancel</Button>}
          </div>
        </>
      ) : row?.body ? (
        <p className={`mt-2 text-sm leading-6 ${row.enabled ? "text-navy" : "text-muted line-through"}`}>{row.body}</p>
      ) : (
        <p className="mt-2 text-sm text-muted">Nothing yet.</p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
        <span>From: {section.from}</span>
        {!shown && row?.body && <button type="button" onClick={() => { setText(row.body); setEditing(true); }} className="font-semibold text-primary">Edit</button>}
        {!shown && row?.body && (
          <button type="button" onClick={() => void setAboutEnabled(row, !row.enabled)} className="font-semibold text-primary">{row.enabled ? "Turn off" : "Turn on"}</button>
        )}
        <button type="button" onClick={onDraft} disabled={busy} className="inline-flex items-center gap-1 font-semibold text-primary disabled:opacity-50">
          {busy && <HelmWheel />}{row?.body || hasDraft ? "Redraft" : "Draft"}
        </button>
      </div>
    </Card>
  );
}

function ChatGptPack({ texts }: { texts: Parameters<typeof chatGptPack>[0] }) {
  const pack = chatGptPack(texts);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (what: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopied(what);
    setTimeout(() => setCopied(null), 1800);
  };
  const box = (what: string, label: string, text: string) => (
    <div className="mt-3">
      <div className="flex items-center gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{label} · {text.length.toLocaleString()} chars</p>
        <button type="button" onClick={() => void copy(what, text)} disabled={!text} aria-label={`Copy ${label}`}
          className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-primary disabled:opacity-40">
          {copied === what ? <><Check className="size-3.5" aria-hidden="true" />Copied</> : <><Copy className="size-3.5" aria-hidden="true" />Copy</>}
        </button>
      </div>
      <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-surface p-2 font-mono text-[11px] leading-5 text-navy">{text || "Approve sections first."}</pre>
    </div>
  );
  return (
    <Card className="p-4">
      <p className="text-sm font-semibold text-navy">Use with ChatGPT</p>
      <p className="mt-1 text-xs leading-5 text-muted">Paste into ChatGPT › Settings › Personalization › Custom instructions.</p>
      {box("about", "About you", pack.about)}
      {box("respond", "How to respond", pack.respond)}
    </Card>
  );
}
