"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ProjectReport } from "@/components/project-report";
import { loadCoachView, type CoachView } from "@/lib/coach";
import { fmtDate } from "@/components/plan-ui";

/** The coach's view-only page: the projects Ryan switched on for sharing, through a private link with no sign-in. */
export default function CoachPage() {
  const { token } = useParams<{ token: string }>();
  const [view, setView] = useState<CoachView | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    loadCoachView(token).then(setView, () => setFailed(true));
  }, [token]);

  return (
    <div className="min-h-dvh bg-[var(--bg)] print:bg-white">
      <div className="flex items-center justify-between gap-3 bg-[var(--navy)] px-4 py-2.5 text-xs text-white md:px-6 print:hidden">
        <span><b className="font-semibold">helm.</b> · Shared projects · view only</span>
        {view && <span className="opacity-80">Link works until {fmtDate(view.expires_at.slice(0, 10))}</span>}
      </div>
      <main className="mx-auto max-w-[880px] space-y-10 px-4 py-6 md:px-0">
        {view === undefined && !failed && <p className="text-sm text-[var(--muted)]">Loading…</p>}
        {failed && <p role="alert" className="text-sm text-[var(--danger)]">Couldn&apos;t load this page. Try again in a moment.</p>}
        {view === null && (
          <div className="rounded-xl border border-[var(--line)] bg-white p-6 text-sm">
            <p className="font-semibold text-[var(--navy)]">This link has expired or was turned off.</p>
            <p className="mt-1 text-[var(--muted)]">Ask for a new link.</p>
          </div>
        )}
        {view && (
          <>
            <div className="flex items-center justify-between gap-3 print:hidden">
              <p className="text-sm text-[var(--muted)]">{view.projects.length} shared {view.projects.length === 1 ? "project" : "projects"}</p>
              {view.projects.length > 0 && (
                <button type="button" onClick={() => window.print()}
                  className="min-h-9 rounded-lg border border-[var(--line)] bg-white px-3 text-xs font-semibold text-[var(--navy)]">Download PDF</button>
              )}
            </div>
            {view.projects.length === 0 && (
              <p className="rounded-xl border border-[var(--line)] bg-white p-6 text-sm text-[var(--muted)]">No projects are shared right now.</p>
            )}
            {view.projects.map((p) => <ProjectReport key={p.id} project={p} />)}
          </>
        )}
      </main>
    </div>
  );
}
