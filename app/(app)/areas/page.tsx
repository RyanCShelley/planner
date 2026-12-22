"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, ChevronRight, DollarSign, Pencil, Plus } from "lucide-react";
import { AskChat, AskTitle } from "@/components/ask-helm";
import { HelmCompass } from "@/components/brand/helm-compass";
import { DeckEditor } from "@/components/deck-editor";
import { RichText } from "@/components/rich-text";
import {
  db,
  mutate,
  useAreaRoles,
  useAreas,
  useCurrentFocuses,
  useDeckCards,
  useGoals,
  useLifePlanDocs,
  useNotebooks,
  useNotes,
  useProjects,
} from "@/lib/data";
import { AreaIcon } from "@/lib/icons";

type Tab = "deck" | "resolutions" | "think_and_grow_rich" | "areas";

/** Strip HTML tags from rich text to show a clean 1–2 line summary on overview cards. */
function plainExcerpt(raw: string | null | undefined, maxLen = 110): string {
  if (!raw) return "";
  const text = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  const firstSentence = text.split(/(?<=[.!?])\s+/)[0] ?? text;
  const pick = firstSentence.length <= maxLen ? firstSentence : text;
  return pick.length > maxLen ? `${pick.slice(0, maxLen - 1).trimEnd()}…` : pick;
}

export default function LifePlanPage() {
  const { areas, reload: reloadAreas } = useAreas();
  const { roles } = useAreaRoles();
  const { docs } = useLifePlanDocs();
  const { cards } = useDeckCards();
  const { focuses } = useCurrentFocuses();
  const { projects } = useProjects();
  const { goals } = useGoals();
  const { notebooks } = useNotebooks();
  const { notes } = useNotes();

  const [mode, setMode] = useState<"overview" | "edit">("overview");
  const [tab, setTab] = useState<Tab>("resolutions");
  const [addingArea, setAddingArea] = useState(false);

  // Direct links like /areas?tab=deck open straight into the editor on that tab.
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("tab");
    if (want === "deck" || want === "resolutions" || want === "think_and_grow_rich" || want === "areas") {
      setTab(want);
      setMode("edit");
    }
  }, []);

  const [resBody, setResBody] = useState("");
  const [tgrBody, setTgrBody] = useState("");
  const [newAreaName, setNewAreaName] = useState("");
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const resDoc = docs.find((d) => d.slug === "resolutions");
  const tgrDoc = docs.find((d) => d.slug === "think_and_grow_rich");

  useEffect(() => {
    if (resDoc && !resBody) setResBody(resDoc.body);
  }, [resDoc?.id]);

  useEffect(() => {
    if (tgrDoc && !tgrBody) setTgrBody(tgrDoc.body);
  }, [tgrDoc?.id]);

  function flash(msg: string) {
    setSavedToast(msg);
    setTimeout(() => setSavedToast((c) => (c === msg ? null : c)), 2000);
  }

  async function saveDoc(slug: "resolutions" | "think_and_grow_rich", title: string, body: string) {
    await mutate(
      db()
        .from("life_plan_docs")
        .upsert({ slug, title, body }, { onConflict: "user_id,slug" }),
      "life_plan_docs",
    );
    flash("Saved");
  }

  async function addArea(e: React.FormEvent) {
    e.preventDefault();
    if (!newAreaName.trim()) return;
    const sort = Math.max(0, ...areas.map((a) => a.sort)) + 1;
    const ok = await mutate(db().from("areas").insert({ name: newAreaName.trim(), sort }), "areas");
    if (ok) {
      setNewAreaName("");
      setAddingArea(false);
      reloadAreas();
    }
  }

  async function addRole(e: React.FormEvent, areaId: string) {
    e.preventDefault();
    const name = (roleDrafts[areaId] ?? "").trim();
    if (!name) return;
    setRoleDrafts((prev) => ({ ...prev, [areaId]: "" }));
    await mutate(db().from("area_roles").insert({ area_id: areaId, name }), "area_roles");
  }

  async function removeRole(roleId: string) {
    await mutate(db().from("area_roles").delete().eq("id", roleId), "area_roles");
  }

  // Overview content derived from Ryan's real data
  const ultimatePurpose = useMemo(() => {
    const missionCard = cards.find((c) => c.kind === "mission");
    if (missionCard?.body?.trim()) return missionCard.body.trim();
    const fromDoc = plainExcerpt(resDoc?.body, 140);
    if (fromDoc) return fromDoc;
    return "Bring glory to God by accomplishing the work He has called me to do.";
  }, [cards, resDoc?.body]);

  const financialSummary = useMemo(() => {
    const finCard = cards.find((c) => c.kind === "financial");
    if (finCard?.body?.trim()) return finCard.body.trim();
    const fromDoc = plainExcerpt(tgrDoc?.body, 110);
    if (fromDoc) return fromDoc;
    return "Define your definite financial vision and steady stewardship rhythm.";
  }, [cards, tgrDoc?.body]);

  const personalDevSummary = useMemo(() => {
    const growthBook = notebooks.find((n) => n.key === "growth");
    const latestGrowthNote = growthBook ? notes.find((n) => n.notebook_id === growthBook.id) : null;
    const excerpt = plainExcerpt(latestGrowthNote?.body || latestGrowthNote?.title, 110);
    if (excerpt) return excerpt;
    return "Turn what you read and learn into daily practice.";
  }, [notebooks, notes]);

  // Ryan's own life areas (exclude the system "General" catch-all on the overview cards)
  const lifeAreas = useMemo(
    () => areas.filter((a) => a.name.trim().toLowerCase() !== "general"),
    [areas],
  );

  const areaCardInfo = (areaId: string) => {
    const currentFocus = focuses.find((f) => f.area_id === areaId && !f.ended_on);
    const activeProject = projects.find((p) => p.area_id === areaId && p.status === "active");
    const projectGoal = activeProject ? goals.find((g) => g.project_id === activeProject.id) : null;
    const areaGoal = goals.find((g) => g.area_id === areaId && !g.project_id);

    const summary =
      plainExcerpt(currentFocus?.body, 96) ||
      plainExcerpt(projectGoal?.goal, 96) ||
      plainExcerpt(areaGoal?.goal, 96) ||
      "Set a clear focus for this area.";

    const linkLabel = activeProject?.title || "Open area focus";
    const href = activeProject ? `/projects/${activeProject.id}` : `/areas/${areaId}`;
    return { summary, linkLabel, href, areaHref: `/areas/${areaId}` };
  };

  if (mode === "overview") {
    return (
      <div className="mx-auto max-w-4xl xl:-my-8 xl:-mr-8 xl:grid xl:max-w-none xl:grid-cols-[minmax(0,1fr)_377px] xl:gap-x-8">
        <div className="min-w-0 space-y-6 pb-12 xl:py-8">
          {/* Header */}
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">Reflection</p>
              <h1 className="mt-0.5 text-[28px] font-bold leading-tight tracking-[-0.02em] text-navy md:text-[34px]">
                Life Plan
              </h1>
              <p className="mt-1 text-sm text-muted">
                The direction behind the work you choose to do.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMode("edit")}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold text-primary shadow-[0_1px_2px_rgba(16,35,55,0.04)] hover:border-primary hover:bg-primary-soft"
            >
              <Pencil className="size-3.5" aria-hidden="true" />
              Edit life plan
            </button>
          </header>

          {/* Ultimate Purpose hero card */}
          <section
            aria-label="Ultimate Purpose"
            className="relative overflow-hidden rounded-[24px] px-6 py-8 text-white shadow-[0_12px_32px_rgba(16,35,55,0.16)] md:px-8 md:py-10"
            style={{
              background:
                "linear-gradient(125deg, #0D3566 0%, #071F3A 55%, #041326 100%)",
            }}
          >
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">
              <HelmCompass className="size-4 text-[#9CCFFF]" />
              <span>Ultimate Purpose</span>
            </div>
            <p className="mt-3 max-w-2xl text-[24px] font-bold leading-[1.2] tracking-[-0.02em] text-white md:text-[32px]">
              {ultimatePurpose}
            </p>
          </section>

          {/* Life areas + Financial vision + Personal development */}
          <section aria-labelledby="life-areas-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="life-areas-heading" className="text-xl font-bold tracking-[-0.01em] text-navy">
                  Life areas
                </h2>
                <p className="text-xs text-muted">
                  Connect what matters to a goal you can act on.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddingArea((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-primary hover:border-primary hover:bg-primary-soft"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Add area
              </button>
            </div>

            {addingArea && (
              <form
                onSubmit={(e) => void addArea(e)}
                className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white p-3"
              >
                <input
                  autoFocus
                  value={newAreaName}
                  onChange={(e) => setNewAreaName(e.target.value)}
                  placeholder="Add new Focus Area…"
                  aria-label="New area name"
                  className="min-h-10 min-w-0 flex-1 rounded-xl border border-line px-3 text-base text-navy outline-none focus:border-primary md:text-sm"
                />
                <button
                  type="submit"
                  disabled={!newAreaName.trim()}
                  className="h-10 rounded-full bg-primary px-4 text-xs font-semibold text-white disabled:opacity-40"
                >
                  + Add Area
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingArea(false);
                    setNewAreaName("");
                  }}
                  className="h-10 rounded-full border border-line px-3 text-xs font-medium text-muted"
                >
                  Cancel
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {/* Ryan's own areas */}
              {lifeAreas.map((a) => {
                const info = areaCardInfo(a.id);
                return (
                  <article
                    key={a.id}
                    className="flex flex-col justify-between rounded-[20px] border border-line bg-white p-4 shadow-[0_1px_3px_rgba(16,35,55,0.03)] transition hover:border-primary/35"
                  >
                    <div>
                      <Link
                        href={info.areaHref}
                        className="flex items-center gap-2.5 text-sm font-bold text-navy hover:text-primary"
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                          <AreaIcon icon={a.icon} className="size-4" />
                        </span>
                        <span className="truncate">{a.name}</span>
                      </Link>
                      <p className="mt-3 text-[15px] font-semibold leading-snug text-navy">
                        {info.summary}
                      </p>
                    </div>
                    <div className="mt-4 border-t border-line/70 pt-3">
                      <Link
                        href={info.href}
                        className="flex items-center justify-between gap-2 text-xs font-semibold text-primary hover:underline"
                      >
                        <span className="truncate">{info.linkLabel}</span>
                        <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                );
              })}

              {/* Financial vision card */}
              <article className="flex flex-col justify-between rounded-[20px] border border-line bg-white p-4 shadow-[0_1px_3px_rgba(16,35,55,0.03)] transition hover:border-primary/35">
                <div>
                  <div className="flex items-center gap-2.5 text-sm font-bold text-navy">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                      <DollarSign className="size-4" aria-hidden="true" />
                    </span>
                    <span>Financial vision</span>
                  </div>
                  <p className="mt-3 text-[15px] font-semibold leading-snug text-navy">
                    {financialSummary}
                  </p>
                </div>
                <div className="mt-4 border-t border-line/70 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setTab("think_and_grow_rich");
                      setMode("edit");
                    }}
                    className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-primary hover:underline"
                  >
                    <span>Financial Focus</span>
                    <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </article>

              {/* Personal development card */}
              <article className="flex flex-col justify-between rounded-[20px] border border-line bg-white p-4 shadow-[0_1px_3px_rgba(16,35,55,0.03)] transition hover:border-primary/35">
                <div>
                  <div className="flex items-center gap-2.5 text-sm font-bold text-navy">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                      <BookOpen className="size-4" aria-hidden="true" />
                    </span>
                    <span>Personal development</span>
                  </div>
                  <p className="mt-3 text-[15px] font-semibold leading-snug text-navy">
                    {personalDevSummary}
                  </p>
                </div>
                <div className="mt-4 border-t border-line/70 pt-3">
                  <Link
                    href="/notebooks?write=growth"
                    className="flex items-center justify-between gap-2 text-xs font-semibold text-primary hover:underline"
                  >
                    <span>Daily reflection</span>
                    <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            </div>
          </section>
        </div>

        {/* Docked Ask Helm rail on Mac (xl+) */}
        <aside
          data-ask-docked
          aria-label="Ask Helm"
          className="hidden min-w-0 flex-col border-l border-line bg-white xl:sticky xl:top-0 xl:flex xl:h-dvh"
        >
          <div className="flex h-14 shrink-0 items-center border-b border-line px-4">
            <AskTitle subtitle="Life Plan" />
          </div>
          <AskChat />
        </aside>
      </div>
    );
  }

  // Edit Life Plan mode (preserves Daily deck, Mission & Resolutions, Financial Focus, Focus Areas & Roles)
  return (
    <div className="mx-auto max-w-[880px] space-y-6 pb-12">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setMode("overview");
              if (window.location.search.includes("tab=")) window.history.replaceState(null, "", "/areas");
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-semibold text-navy hover:border-primary"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Life Plan
          </button>
          <h1 className="text-[24px] font-bold tracking-tight text-[var(--navy)] md:text-[28px]">Edit Life Plan</h1>
        </div>
        <div className="flex items-center gap-2">
          {savedToast && <span className="text-xs font-medium text-[var(--primary)]">✓ {savedToast}</span>}
          {tab === "resolutions" && (
            <button
              type="button"
              onClick={() => void saveDoc("resolutions", "Mission & Resolutions", resBody)}
              className="rounded-full bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
            >
              Save Changes
            </button>
          )}
          {tab === "think_and_grow_rich" && (
            <button
              type="button"
              onClick={() => void saveDoc("think_and_grow_rich", "Think & Grow Rich — Financial Focus", tgrBody)}
              className="rounded-full bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]"
            >
              Save Changes
            </button>
          )}
        </div>
      </header>

      <div className="-mx-4 flex gap-5 overflow-x-auto border-b border-[var(--line)] px-4 md:mx-0 md:gap-6 md:px-0">
        {(
          [
            ["deck", "Daily deck"],
            ["resolutions", "Mission & Resolutions"],
            ["think_and_grow_rich", "Financial Focus (Think & Grow Rich)"],
            ["areas", "Focus Areas & Roles"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`shrink-0 whitespace-nowrap border-b-2 pb-3 text-sm font-medium transition ${
              tab === id
                ? "border-[var(--primary)] font-semibold text-[var(--navy)]"
                : "border-transparent text-[var(--muted)] hover:text-[var(--navy)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "deck" && <DeckEditor />}

      {tab === "resolutions" && (
        <section className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
          <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--surface)] px-6 py-3.5">
            <span className="text-base font-semibold text-[var(--navy)]">Mission &amp; Resolutions (Chief Aim)</span>
            <span className="text-xs text-[var(--muted)]">Personal Document</span>
          </div>
          <div className="p-6">
            <RichText
              key={`res-${resDoc?.id ?? "new"}`}
              value={resBody}
              onChange={setResBody}
              label="Mission and Resolutions"
              placeholder="Write or paste your Life Mission, Chief Aim, and Resolutions…"
            />
          </div>
        </section>
      )}

      {tab === "think_and_grow_rich" && (
        <section className="overflow-hidden rounded-2xl border border-[var(--line)] border-l-4 border-l-[var(--primary)] bg-white">
          <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--primary-soft)]/60 px-6 py-3.5">
            <span className="text-base font-semibold text-[var(--navy)]">
              Think &amp; Grow Rich — Financial Focus &amp; Vision
            </span>
          </div>
          <div className="p-6">
            <RichText
              key={`tgr-${tgrDoc?.id ?? "new"}`}
              value={tgrBody}
              onChange={setTgrBody}
              label="Financial Focus"
              placeholder="Define your definite financial target, date, and plan of service…"
            />
          </div>
        </section>
      )}

      {tab === "areas" && (
        <section className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {areas.map((a) => {
              const areaRoles = roles.filter((r) => r.area_id === a.id);
              return (
                <div key={a.id} className="flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-white p-5">
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <Link href={`/areas/${a.id}`} className="flex items-center gap-2 text-lg font-semibold text-[var(--navy)] hover:text-[var(--primary)]">
                        <AreaIcon icon={a.icon} color={a.color} className="size-4" />
                        <span>{a.name}</span>
                      </Link>
                      <Link href={`/areas/${a.id}`} className="text-xs font-medium text-[var(--muted)] hover:text-[var(--navy)]">
                        Open →
                      </Link>
                    </div>

                    <div className="mb-4 flex flex-wrap gap-1.5">
                      {areaRoles.length === 0 ? (
                        <span className="text-xs text-[var(--muted)]">No roles added yet.</span>
                      ) : (
                        areaRoles.map((r) => (
                          <span
                            key={r.id}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--navy)]"
                          >
                            <AreaIcon icon={r.icon} color={a.color} className="size-3.5" />
                            {r.name}
                            <button
                              type="button"
                              onClick={() => void removeRole(r.id)}
                              className="text-[var(--muted)] hover:text-[var(--danger)]"
                              aria-label={`Remove ${r.name}`}
                            >
                              ×
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <form onSubmit={(e) => void addRole(e, a.id)} className="flex gap-2">
                    <input
                      value={roleDrafts[a.id] ?? ""}
                      onChange={(e) => setRoleDrafts((prev) => ({ ...prev, [a.id]: e.target.value }))}
                      placeholder={`Add role under ${a.name}…`}
                      className="flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text)] outline-none focus:border-[var(--primary)] focus:bg-white"
                    />
                    <button
                      type="submit"
                      disabled={!(roleDrafts[a.id] ?? "").trim()}
                      className="rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                    >
                      + Role
                    </button>
                  </form>
                </div>
              );
            })}
          </div>

          <form onSubmit={(e) => void addArea(e)} className="flex max-w-md gap-2">
            <input
              value={newAreaName}
              onChange={(e) => setNewAreaName(e.target.value)}
              placeholder="Add new Focus Area…"
              className="flex-1 rounded-xl border border-[var(--line)] bg-white px-3.5 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
            />
            <button
              type="submit"
              disabled={!newAreaName.trim()}
              className="rounded-xl bg-[var(--navy)] px-4 py-2 text-xs font-medium text-white disabled:opacity-40"
            >
              + Add Area
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
