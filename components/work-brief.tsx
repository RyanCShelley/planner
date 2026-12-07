"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AtSign, Briefcase, ChevronDown, ExternalLink, RefreshCw } from "lucide-react";
import { changed, showError, useDailyBrief, useWorkBriefSettings } from "@/lib/data";
import { makeWorkBrief } from "@/lib/integrations";
import type { BriefMention, BriefTask, DailyBrief } from "@/lib/types";

const OPEN_KEY = "helm:work-brief-open";
const SHOW = 8; // rows per section before "and N more"

const fmtDue = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const fmtTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }) : "");

/** Today: the Teamwork work brief (weekdays). Read-only; every row links to Teamwork. */
export function WorkBrief({ day }: { day: string }) {
  const { settings } = useWorkBriefSettings();
  const { brief, loading } = useDailyBrief(day);
  const [open, setOpen] = useState(false);
  const [making, setMaking] = useState(false);
  useEffect(() => setOpen(localStorage.getItem(OPEN_KEY) === "1"), []);
  const toggle = () => {
    localStorage.setItem(OPEN_KEY, open ? "0" : "1");
    setOpen(!open);
  };

  async function remake() {
    setMaking(true);
    try {
      await makeWorkBrief();
      changed();
    } catch (e) {
      showError(e instanceof Error ? e.message : "Helm couldn't make the brief.");
    } finally {
      setMaking(false);
    }
  }

  if (loading || !settings) return null;
  const weekday = ![0, 6].includes(new Date(`${day}T12:00:00`).getDay());
  if (!brief && (!settings.enabled || !weekday)) return null;

  const refresh = (
    <button type="button" onClick={remake} disabled={making} aria-label="Refresh the work brief"
      className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-surface-muted hover:text-navy disabled:opacity-50">
      <RefreshCw className={`size-4 ${making ? "animate-spin" : ""}`} aria-hidden="true" />
    </button>
  );

  return (
    <section aria-label="Work brief" data-testid="work-brief" className="rounded-[var(--radius-card)] border border-line bg-white">
      <div className="flex items-start gap-3 p-3 md:p-4">
        <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] bg-primary-soft text-primary md:size-9">
          <Briefcase className="size-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-semibold text-navy">Work brief <span className="font-normal text-muted">· Teamwork</span></h2>
          {!brief ? (
            <p className="text-[13px] leading-5 text-muted">Your brief arrives at 6:30 AM. Use refresh to make it now.</p>
          ) : brief.error ? (
            <p role="alert" className="text-[13px] leading-5 text-danger">{brief.error}</p>
          ) : (
            <div data-testid="work-brief-summary" className="space-y-1 text-[13px] leading-5">
              {brief.summary.split("\n").map((line, i, all) => (
                <p key={i} className={i === all.length - 1 && all.length > 1 ? "text-xs text-muted" : "text-navy"}>{line}</p>
              ))}
            </div>
          )}
        </div>
        {refresh}
      </div>
      {brief && !brief.error && (brief.tasks.length > 0 || brief.mentions.length > 0) && (
        <>
          <button type="button" onClick={toggle} aria-expanded={open}
            className="flex min-h-11 w-full items-center justify-between border-t border-line px-4 text-[13px] font-medium text-primary hover:bg-surface-muted">
            {open ? "Hide tasks and mentions" : `Show ${brief.tasks.length} ${brief.tasks.length === 1 ? "task" : "tasks"} and ${brief.mentions.length} ${brief.mentions.length === 1 ? "mention" : "mentions"}`}
            <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
          {open && <BriefDetail brief={brief} />}
        </>
      )}
      {!settings.enabled && (
        <p className="border-t border-line px-4 py-2 text-xs text-muted">
          The weekday brief is off. <Link href="/settings#brief" className="text-primary hover:underline">Turn it on</Link>
        </p>
      )}
    </section>
  );
}

function BriefDetail({ brief }: { brief: DailyBrief }) {
  const groups: [string, BriefTask[]][] = [
    ["Overdue", brief.tasks.filter((t) => t.when === "overdue")],
    ["Due today", brief.tasks.filter((t) => t.when === "today")],
    ["Next 7 days", brief.tasks.filter((t) => t.when === "upcoming")],
  ];
  return (
    <div className="space-y-4 border-t border-line px-4 pb-4 pt-3">
      {brief.mentions.length > 0 && <Section title="Mentions" count={brief.mentions.length}>
        {brief.mentions.slice(0, SHOW).map((m) => <MentionRow key={m.id} m={m} />)}
      </Section>}
      {groups.filter(([, ts]) => ts.length).map(([title, ts]) => (
        <Section key={title} title={title} count={ts.length} danger={title === "Overdue"}>
          {ts.slice(0, SHOW).map((t) => <TaskRow key={t.id} t={t} />)}
        </Section>
      ))}
    </div>
  );
}

function Section({ title, count, danger, children }: { title: string; count: number; danger?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <h3 className={`mb-1 text-[11px] font-semibold uppercase tracking-wide ${danger ? "text-danger" : "text-muted"}`}>{title} · {count}</h3>
      <ul className="divide-y divide-line">{children}</ul>
      {count > SHOW && <p className="pt-1 text-xs text-muted">and {count - SHOW} more in Teamwork</p>}
    </div>
  );
}

function TaskRow({ t }: { t: BriefTask }) {
  return (
    <li>
      <a href={t.url} target="_blank" rel="noopener noreferrer" className="group flex min-h-10 items-center gap-2 py-1.5 text-[13px]">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-navy group-hover:text-primary">{t.name}</span>
          {t.project && <span className="block truncate text-xs text-muted">{t.project}</span>}
        </span>
        {t.when !== "today" && <span className={`shrink-0 text-xs ${t.when === "overdue" ? "text-danger" : "text-muted"}`}>{fmtDue(t.due)}</span>}
        <ExternalLink className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
      </a>
    </li>
  );
}

function MentionRow({ m }: { m: BriefMention }) {
  return (
    <li>
      <a href={m.url} target="_blank" rel="noopener noreferrer" className="group flex gap-2 py-2 text-[13px]">
        <AtSign className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-navy group-hover:text-primary">
            <span className="font-medium">{m.from}</span>{m.on ? <> on {m.on}</> : null}
          </span>
          <span className="line-clamp-2 text-xs text-muted">{m.text}</span>
          <span className="block text-xs text-muted">{[m.project, fmtTime(m.at)].filter(Boolean).join(" · ")}</span>
        </span>
        <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden="true" />
      </a>
    </li>
  );
}
