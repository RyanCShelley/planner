"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ProjectReport } from "@/components/project-report";
import { loadOwnReport, type ReportProject } from "@/lib/coach";

/** A clean page of one project for Print / Save as PDF (iPhone: Share > Print > pinch to save). Opens the print dialog once loaded. */
export default function PrintProjectPage() {
  return <Suspense><PrintProject /></Suspense>;
}

function PrintProject() {
  const { id } = useParams<{ id: string }>();
  const auto = useSearchParams().get("print") !== "0";
  const [project, setProject] = useState<ReportProject | null | undefined>(undefined);
  useEffect(() => {
    loadOwnReport(id).then(setProject, () => setProject(null));
  }, [id]);
  useEffect(() => {
    if (!project || !auto) return;
    const t = setTimeout(() => window.print(), 300);
    return () => clearTimeout(t);
  }, [project, auto]);

  return (
    <div className="min-h-dvh bg-[var(--bg)] print:bg-white">
      <div className="mx-auto flex max-w-[880px] items-center justify-between gap-3 px-4 pt-4 md:px-0 print:hidden">
        <Link href={`/projects/${id}`} className="text-xs font-medium text-[var(--muted)]">← Back to the project</Link>
        <button type="button" onClick={() => window.print()} className="min-h-9 rounded-lg bg-[var(--primary)] px-3 text-xs font-semibold text-white">
          Print or save as PDF
        </button>
      </div>
      <main className="mx-auto max-w-[880px] px-4 py-6 md:px-0">
        <p className="mb-4 text-xs text-[var(--muted)]">
          <b className="font-semibold text-[var(--navy)]">helm.</b> · Exported {new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
        </p>
        {project === undefined && <p className="text-sm text-[var(--muted)]">Loading…</p>}
        {project === null && <p className="text-sm text-[var(--danger)]">Project not found.</p>}
        {project && <ProjectReport project={project} />}
      </main>
    </div>
  );
}
