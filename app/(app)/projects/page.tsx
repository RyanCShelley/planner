"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { db, showError, useAreas, useProjects } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { AreaHeading, fmtDate } from "@/components/plan-ui";

export default function ProjectsPage() {
  const router = useRouter();
  const { areas } = useAreas();
  const { projects } = useProjects();

  async function newProject(area_id: string) {
    const { data, error } = await db()
      .from("projects")
      .insert({ area_id, title: "New project", start_date: today(), finish_date: addDays(today(), 90) })
      .select("id")
      .single();
    if (error) return showError(error.message);
    router.push(`/projects/${data.id}?new=1`);
  }

  return (
    <div className="max-w-3xl space-y-8">
      <h1 className="font-serif text-2xl font-semibold tracking-tight text-heading">Projects</h1>

      {areas.map((a) => {
        const ps = projects.filter((p) => p.area_id === a.id && p.status !== "done");
        return (
          <section key={a.id} aria-label={a.name} className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <AreaHeading area={a} />
              <button
                onClick={() => newProject(a.id)}
                className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-heading hover:border-button"
              >
                + Project
              </button>
            </div>

            {ps.length === 0 ? (
              <p className="py-1 text-sm text-muted">No active projects.</p>
            ) : (
              <div className="divide-y divide-line rounded-xl border border-line bg-white">
                {ps.map((p) => (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    className="flex items-center justify-between px-4 py-3 transition hover:bg-surface"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-heading">{p.title}</div>
                      {p.finish_date && (
                        <div className="text-xs text-muted">Target: {fmtDate(p.finish_date)}</div>
                      )}
                    </div>
                    <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-medium text-muted">
                      {p.status}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
