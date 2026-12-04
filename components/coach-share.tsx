"use client";

import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { db, mutate, useProjects, useTableRows } from "@/lib/data";
import type { Project } from "@/lib/types";
import { fmtDate } from "./plan-ui";

type CoachLink = { id: string; token: string; expires_at: string; revoked_at: string | null; last_viewed_at: string | null; created_at: string };

const btn = "min-h-9 rounded-lg border border-[var(--line)] bg-white px-3 text-xs font-semibold text-[var(--navy)] hover:border-[var(--primary)]";

/** The live coach link (not revoked, not expired), newest first. */
function useCoachLink() {
  const { rows } = useTableRows<CoachLink>("coach_links", () =>
    db().from("coach_links").select("*").is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(1));
  return { link: rows?.[0] ?? null, loading: rows === null };
}

/**
 * "Share with coach": switch this project on or off for the one private link, and make, copy, renew or turn off that link.
 * The link opens a view-only page of every switched-on project, with no sign-in (Ryan's choice).
 */
export function CoachShareDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const { link, loading } = useCoachLink();
  const { projects } = useProjects();
  const [copied, setCopied] = useState(false);
  // Flips at once; the saved value takes over when it arrives (or puts it back if the save failed).
  const [on, setOn] = useState(!!project.coach_shared);
  useEffect(() => setOn(!!project.coach_shared), [project.coach_shared]);
  const shared = projects.filter((p) => p.coach_shared);
  const url = link ? `${window.location.origin}/coach/${link.token}` : "";

  async function setShared(next: boolean) {
    setOn(next);
    if (!(await mutate(db().from("projects").update({ coach_shared: next }).eq("id", project.id)))) setOn(!next);
  }
  const create = () => mutate(db().from("coach_links").insert({}));
  const renew = () => link && mutate(db().from("coach_links").update({ expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString() }).eq("id", link.id));
  const turnOff = () => link && mutate(db().from("coach_links").update({ revoked_at: new Date().toISOString() }).eq("id", link.id));
  async function copy() {
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--navy)]/35 md:items-start md:pt-24" onClick={onClose}>
      <div role="dialog" aria-label="Share with your coach" onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 pb-8 shadow-xl md:w-[560px] md:rounded-2xl md:pb-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-[var(--navy)]">Share with your coach</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--primary-soft)]">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-1 text-sm text-[var(--muted)]">
          One private link shows the projects you switch on: why, goal, milestones, actions and where you are. View only, no notes.
          Anyone with the link can open it until it expires or you turn it off.
        </p>

        <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl border border-[var(--line)] p-3">
          <input type="checkbox" role="switch" checked={on} onChange={(e) => void setShared(e.target.checked)}
            className="size-5 shrink-0 accent-[var(--primary)]" aria-label="Share this project with your coach" />
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-medium text-[var(--navy)]">Share this project</span>
            <span className="block truncate text-xs text-[var(--muted)]">{project.title}</span>
          </span>
        </label>

        <div className="mt-4">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Your coach link</h3>
          {loading ? null : link ? (
            <div className="mt-2 space-y-2">
              <div className="flex gap-2">
                <input readOnly value={url} aria-label="Coach link" onFocus={(e) => e.target.select()}
                  className="min-h-9 min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 text-xs text-[var(--navy)] outline-none" />
                <button type="button" onClick={() => void copy()} className={`${btn} inline-flex items-center gap-1.5`}>
                  {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
                  {copied ? "Copied" : "Copy link"}
                </button>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Works until {fmtDate(link.expires_at.slice(0, 10))} · {link.last_viewed_at ? `last opened ${fmtDate(link.last_viewed_at.slice(0, 10))}` : "not opened yet"}
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void renew()} className={btn}>Renew for 30 days</button>
                <button type="button" onClick={() => void turnOff()} className={`${btn} text-[var(--danger)]`}>Turn off link</button>
              </div>
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => void create()} className="min-h-9 rounded-lg bg-[var(--primary)] px-3 text-xs font-semibold text-white">
                Create coach link
              </button>
              <span className="text-xs text-[var(--muted)]">It works for 30 days, and you can turn it off any time.</span>
            </div>
          )}
        </div>

        <div className="mt-4 border-t border-[var(--line)] pt-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Shared right now ({shared.length})</h3>
          {shared.length === 0 ? <p className="mt-1 text-xs text-[var(--muted)]">No projects yet. Your coach sees an empty page.</p> : (
            <ul className="mt-1 space-y-0.5 text-sm text-[var(--navy)]">
              {shared.map((p) => <li key={p.id} className="truncate">• {p.title}</li>)}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
