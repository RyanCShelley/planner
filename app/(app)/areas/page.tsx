"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RichText } from "@/components/rich-text";
import { db, mutate, useAreaRoles, useAreas, useLifePlanDocs } from "@/lib/data";
import { AreaIcon } from "@/lib/icons";
import { DeckEditor } from "@/components/deck-editor";

type Tab = "deck" | "resolutions" | "think_and_grow_rich" | "areas";

export default function LifePlanPage() {
  const { areas, reload: reloadAreas } = useAreas();
  const { roles } = useAreaRoles();
  const { docs } = useLifePlanDocs();

  const [tab, setTab] = useState<Tab>("resolutions");
  // Today's "Set up" link opens the Deck tab.
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("tab");
    if (want === "deck" || want === "resolutions" || want === "think_and_grow_rich" || want === "areas") setTab(want);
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
    );
    flash("Saved");
  }

  async function addArea(e: React.FormEvent) {
    e.preventDefault();
    if (!newAreaName.trim()) return;
    const sort = Math.max(0, ...areas.map((a) => a.sort)) + 1;
    await mutate(db().from("areas").insert({ name: newAreaName.trim(), sort }));
    setNewAreaName("");
    reloadAreas();
  }

  async function addRole(e: React.FormEvent, areaId: string) {
    e.preventDefault();
    const name = (roleDrafts[areaId] ?? "").trim();
    if (!name) return;
    setRoleDrafts((prev) => ({ ...prev, [areaId]: "" }));
    await mutate(db().from("area_roles").insert({ area_id: areaId, name }));
  }

  async function removeRole(roleId: string) {
    await mutate(db().from("area_roles").delete().eq("id", roleId));
  }

  return (
    <div className="mx-auto max-w-[880px] space-y-6 pb-12">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <h1 className="text-[28px] font-semibold tracking-tight text-[var(--navy)]">Life Plan</h1>
        <div className="flex items-center gap-2">
          {savedToast && <span className="text-xs font-medium text-[var(--primary)]">✓ {savedToast}</span>}
          {tab === "resolutions" && (
            <button
              onClick={() => saveDoc("resolutions", "Mission & Resolutions", resBody)}
              className="rounded-full bg-[var(--primary)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--primary-hover)]"
            >
              Save Changes
            </button>
          )}
          {tab === "think_and_grow_rich" && (
            <button
              onClick={() => saveDoc("think_and_grow_rich", "Think & Grow Rich — Financial Focus", tgrBody)}
              className="rounded-full bg-[var(--primary)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--primary-hover)]"
            >
              Save Changes
            </button>
          )}
        </div>
      </header>

      {/* 3 Editorial Sub-Tabs with Gold Underline */}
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
            onClick={() => setTab(id)}
            className={`shrink-0 whitespace-nowrap border-b-2 pb-3 text-sm font-medium transition ${
              tab === id
                ? "border-[var(--sun-strong)] font-semibold text-[var(--navy)]"
                : "border-transparent text-[var(--muted)] hover:text-[var(--navy)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "deck" && <DeckEditor />}

      {/* Tab 1: Mission & Resolutions (Chief Aim) */}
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

      {/* Tab 2: Financial Focus (Think & Grow Rich) */}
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

      {/* Tab 3: Focus Areas & Specific Roles (2x2 Grid) */}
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
                              onClick={() => removeRole(r.id)}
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

                  <form onSubmit={(e) => addRole(e, a.id)} className="flex gap-2">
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

          <form onSubmit={addArea} className="flex max-w-md gap-2">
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
