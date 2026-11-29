"use client";

import { useEffect, useState } from "react";
import { RichText } from "@/components/rich-text";
import { completeItem, db, mutate, openCapture, useAreas, useItems, useProjects } from "@/lib/data";
import { addDays, firstOfNextMonth, nextMonday, today } from "@/lib/dates";
import { extractImageList, suggestTriage, triageBatch, type TriageSuggestion } from "@/lib/integrations";
import type { Item, Repeat } from "@/lib/types";

type TriageType = "task" | "note" | "project";

export default function InboxPage() {
  const { areas } = useAreas();
  const { projects } = useProjects();
  const { items: allOpenItems, loading } = useItems();

  const [viewMode, setViewMode] = useState<"inbox" | "all">("inbox");
  const [areaFilter, setAreaFilter] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [extractingPhoto, setExtractingPhoto] = useState(false);
  const [organizingAll, setOrganizingAll] = useState(false);
  const [applyingAll, setApplyingAll] = useState(false);

  const inboxItems = allOpenItems.filter((i) => !i.due_date && !i.block_id);
  const items =
    viewMode === "inbox"
      ? inboxItems
      : allOpenItems.filter((i) => areaFilter === "all" || (areaFilter === "none" ? !i.area_id : i.area_id === areaFilter));

  const [title, setTitle] = useState("");
  const [notesHtml, setNotesHtml] = useState("");
  const [triageType, setTriageType] = useState<TriageType>("task");
  const [areaId, setAreaId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [estMin, setEstMin] = useState<number>(30);
  const [cadence, setCadence] = useState<"once" | "repeating" | "ongoing">("once");
  const [saving, setSaving] = useState(false);
  const [suggestions, setSuggestions] = useState<Record<string, TriageSuggestion>>({});
  const [loadingSuggest, setLoadingSuggest] = useState(false);

  const selected: Item | null = items.find((i) => i.id === selectedId) ?? items[0] ?? null;

  useEffect(() => {
    if (!selected) {
      setMobileDetailOpen(false);
      return;
    }
    setSelectedId(selected.id);
    setTitle(selected.title);
    setNotesHtml(selected.notes ?? "");

    const sug = suggestions[selected.id];
    if (sug) {
      setTriageType(sug.type || "task");
      const matchedArea = areas.find((a) => a.name.toLowerCase() === sug.area?.toLowerCase());
      setAreaId(matchedArea?.id ?? areas[0]?.id ?? "");
      const matchedProj = sug.project
        ? projects.find((p) => p.title.toLowerCase() === sug.project?.toLowerCase())
        : undefined;
      setProjectId(matchedProj?.id ?? "");
      setEstMin(sug.est_min ?? selected.est_min ?? 30);
    } else {
      setTriageType(selected.project_id ? "project" : "task");
      setAreaId(selected.area_id ?? areas[0]?.id ?? "");
      setProjectId(selected.project_id ?? "");
      setEstMin(selected.est_min ?? 30);
    }
    setDueDate(selected.due_date ?? "");
    setCadence(selected.repeat !== "never" ? "repeating" : "once");
  }, [selected?.id, areas.length, suggestions]);

  async function saveBulkDump(e?: React.FormEvent, organizeAfter = false) {
    e?.preventDefault();
    const lines = bulkText
      .split("\n")
      .map((l) => l.replace(/^[-•*\d.)\s]+/, "").trim())
      .filter(Boolean);
    if (!lines.length && !organizeAfter) return;
    if (bulkSaving || organizingAll) return;

    setBulkSaving(true);
    try {
      let inserted: { id: string; title: string }[] = [];
      if (lines.length) {
        const { data } = await db()
          .from("items")
          .insert(lines.map((t) => ({ title: t })))
          .select("id,title");
        inserted = (data ?? []) as { id: string; title: string }[];
        await mutate(Promise.resolve({ error: null }));
        setBulkText("");
      }
      setBulkOpen(false);
      if (organizeAfter) {
        const targets = inserted.length
          ? [...inserted, ...items.map((i) => ({ id: i.id, title: i.title }))]
          : items.map((i) => ({ id: i.id, title: i.title }));
        if (targets.length) {
          setOrganizingAll(true);
          try {
            const list = await triageBatch(targets);
            const next: Record<string, TriageSuggestion> = { ...suggestions };
            for (const s of list) {
              if (s.id) next[s.id] = s;
            }
            setSuggestions(next);
          } finally {
            setOrganizingAll(false);
          }
        }
      }
    } finally {
      setBulkSaving(false);
    }
  }

  async function applyAllSuggestions() {
    const entries = items.filter((i) => suggestions[i.id]);
    if (!entries.length || applyingAll) return;
    setApplyingAll(true);
    try {
      for (const item of entries) {
        const sug = suggestions[item.id];
        const matchedArea = areas.find((a) => a.name.toLowerCase() === sug.area?.toLowerCase()) ?? areas[0];
        if (sug.type === "note") {
          await mutate(
            db().from("notes").insert({
              title: item.title,
              body: item.notes ?? "",
              kind: "note",
              area_id: matchedArea?.id ?? null,
            }),
          );
          await mutate(db().from("items").delete().eq("id", item.id));
        } else {
          const matchedProj = sug.project
            ? projects.find((p) => p.title.toLowerCase() === sug.project?.toLowerCase())
            : undefined;
          await mutate(
            db()
              .from("items")
              .update({
                area_id: matchedArea?.id ?? null,
                project_id: sug.type === "project" && matchedProj ? matchedProj.id : null,
                est_min: sug.est_min ?? 30,
              })
              .eq("id", item.id),
          );
        }
      }
      setSuggestions({});
      setMobileDetailOpen(false);
    } finally {
      setApplyingAll(false);
    }
  }

  async function requestSuggestion(item: Item) {
    if (suggestions[item.id] || loadingSuggest) return;
    setLoadingSuggest(true);
    try {
      const res = await suggestTriage(item.title);
      setSuggestions((prev) => ({ ...prev, [item.id]: res }));
    } catch {
      // AI key optional
    } finally {
      setLoadingSuggest(false);
    }
  }

  async function fileAndNext() {
    if (!selected || saving) return;
    setSaving(true);
    try {
      const targetArea = areaId || areas[0]?.id || null;
      if (triageType === "note") {
        await mutate(
          db()
            .from("notes")
            .insert({
              title: title.trim() || "Untitled note",
              body: notesHtml,
              kind: "note",
              area_id: targetArea,
            }),
        );
        await mutate(db().from("items").delete().eq("id", selected.id));
      } else {
        const repeat: Repeat = cadence === "repeating" ? "weekly" : "never";
        await mutate(
          db()
            .from("items")
            .update({
              title: title.trim() || "Untitled",
              notes: notesHtml || null,
              area_id: targetArea,
              project_id: triageType === "project" && projectId ? projectId : null,
              due_date: dueDate || null,
              est_min: estMin,
              repeat,
            })
            .eq("id", selected.id),
        );
      }
      const next = items.find((i) => i.id !== selected.id);
      setSelectedId(next?.id ?? null);
      if (!next) setMobileDetailOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function discard() {
    if (!selected || saving) return;
    setSaving(true);
    try {
      await mutate(db().from("items").delete().eq("id", selected.id));
      const next = items.find((i) => i.id !== selected.id);
      setSelectedId(next?.id ?? null);
      if (!next) setMobileDetailOpen(false);
    } finally {
      setSaving(false);
    }
  }

  const activeProjects = projects.filter((p) => p.status !== "done");
  const suggestedCount = items.filter((i) => suggestions[i.id]).length;

  return (
    <div className="-mx-4 -mt-4 flex flex-col bg-white md:-m-8 lg:grid lg:min-h-[calc(100dvh-56px)] lg:grid-cols-[minmax(320px,1fr)_420px]">
      {/* Left Pane: Capture Queue + Bulk Capture */}
      <section
        className={`${
          mobileDetailOpen ? "hidden" : "flex"
        } flex-col lg:flex lg:border-r lg:border-[#E4E7E5]`}
      >
        <header className="space-y-3 border-b border-[#E4E7E5] px-4 py-3.5 md:px-6 md:py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="inline-flex rounded-full border border-[#E4E7E5] bg-[#F3F6F5] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("inbox")}
                  className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                    viewMode === "inbox" ? "bg-white text-[#0B2436] shadow-xs" : "text-[#64716D] hover:text-[#0B2436]"
                  }`}
                >
                  Inbox ({inboxItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("all")}
                  className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                    viewMode === "all" ? "bg-white text-[#0B2436] shadow-xs" : "text-[#64716D] hover:text-[#0B2436]"
                  }`}
                >
                  All Tasks ({allOpenItems.length})
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBulkOpen((v) => !v)}
                className={`min-h-[38px] whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-medium transition md:min-h-0 ${
                  bulkOpen
                    ? "border-[#1F4D45] bg-[#EAF1EF] text-[#1F4D45]"
                    : "border-[#E4E7E5] bg-[#F8F8F6] text-[#0B2436] hover:bg-[#F3F6F5]"
                }`}
              >
                + Bulk Capture
              </button>
              <button
                type="button"
                onClick={() => openCapture("text")}
                className="min-h-[38px] whitespace-nowrap rounded-full border border-[#E4E7E5] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0B2436] hover:bg-[#F3F6F5] md:min-h-0"
              >
                + Quick Capture
              </button>
            </div>
          </div>

          {viewMode === "all" && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setAreaFilter("all")}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  areaFilter === "all" ? "bg-[#0B2436] text-white" : "bg-[#F3F6F5] text-[#64716D] hover:text-[#0B2436]"
                }`}
              >
                All Areas
              </button>
              {areas.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAreaFilter(a.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                    areaFilter === a.id ? "bg-[#0B2436] text-white" : "bg-[#F3F6F5] text-[#64716D] hover:text-[#0B2436]"
                  }`}
                >
                  {a.name}
                </button>
              ))}
            </div>
          )}
        </header>

        {/* Inline Bulk Capture Drawer */}
        {bulkOpen && (
          <form onSubmit={(e) => saveBulkDump(e, false)} className="space-y-3 border-b border-[#E4E7E5] bg-[#FAFAF8] p-4 md:px-6">
            <textarea
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              rows={5}
              autoFocus
              placeholder="Dump everything on your mind — one task or thought per line, or snap a photo of a paper list below."
              className="w-full resize-none rounded-xl border border-[#E4E7E5] bg-white p-3.5 text-sm leading-relaxed text-[#252825] outline-none focus:border-[#1F4D45]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4E7E5] bg-white px-3 py-1.5 text-xs font-medium text-[#0B2436] transition hover:border-[#1F4D45]">
                  <span>📷</span>
                  <span>{extractingPhoto ? "Reading photo…" : "Photo List"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={extractingPhoto}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setExtractingPhoto(true);
                      try {
                        const lines = await extractImageList(file);
                        if (lines.length) {
                          setBulkText((prev) => (prev ? `${prev}\n${lines.join("\n")}` : lines.join("\n")));
                        }
                      } finally {
                        setExtractingPhoto(false);
                        e.target.value = "";
                      }
                    }}
                    className="hidden"
                  />
                </label>
                <span className="text-xs text-[#64716D]">
                  {bulkText.split("\n").filter((l) => l.trim()).length} lines ready
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkOpen(false)}
                  className="rounded-lg border border-[#E4E7E5] bg-white px-3 py-1.5 text-xs font-medium text-[#252825]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => saveBulkDump(undefined, true)}
                  disabled={bulkSaving || organizingAll || extractingPhoto || (!bulkText.trim() && items.length === 0)}
                  className="rounded-lg border border-[#B69B6C]/70 bg-[#F8F5EF] px-3.5 py-1.5 text-xs font-medium text-[#0B2436] hover:bg-[#F2ECE0] disabled:opacity-40"
                >
                  {organizingAll ? "Organizing…" : "✦ Organize All"}
                </button>
                <button
                  type="submit"
                  disabled={bulkSaving || extractingPhoto || !bulkText.trim()}
                  className="rounded-lg bg-[#1F4D45] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                >
                  {bulkSaving ? "Adding…" : "Add to Inbox"}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* User-Approved Batch Apply Bar */}
        {suggestedCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E7E5] bg-[#F8F5EF] px-4 py-2.5 md:px-6">
            <span className="text-xs font-medium text-[#0B2436]">
              <span className="text-[#B69B6C]">✦</span> Helm suggested tags &amp; estimates for {suggestedCount} item
              {suggestedCount === 1 ? "" : "s"} (items stay in Inbox until you set a date):
            </span>
            <button
              type="button"
              onClick={applyAllSuggestions}
              disabled={applyingAll}
              className="rounded-full bg-[#1F4D45] px-3.5 py-1 text-xs font-semibold text-white hover:bg-[#286459] disabled:opacity-40"
            >
              {applyingAll ? "Applying…" : "Apply Tags & Estimates"}
            </button>
          </div>
        )}

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4 md:p-5">
          {!loading && items.length === 0 ? (
            <div className="grid place-items-center rounded-2xl border border-[#E4E7E5] bg-[#FAFAF8] px-6 py-16 text-center">
              <p className="font-serif text-lg font-medium text-[#0B2436]">
                {viewMode === "inbox" ? "Inbox zero." : "No open tasks."}
              </p>
              <p className="mt-1 text-sm text-[#64716D]">Everything has a place.</p>
              <button
                type="button"
                onClick={() => setBulkOpen(true)}
                className="mt-4 rounded-full bg-[#1F4D45] px-4 py-2 text-xs font-semibold text-white"
              >
                + Bulk Capture
              </button>
            </div>
          ) : (
            items.map((item) => {
              const active = selected?.id === item.id;
              const sug = suggestions[item.id];
              const area = item.area_id ? areas.find((a) => a.id === item.area_id) : null;
              const isToday = item.due_date === today();
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    setSelectedId(item.id);
                    setMobileDetailOpen(true);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      setSelectedId(item.id);
                      setMobileDetailOpen(true);
                    }
                  }}
                  className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-[#1F4D45] bg-[#F3F6F5] shadow-xs"
                      : "border-[#E4E7E5] bg-white hover:border-[#DCD5C3] hover:bg-[#FAFAF8]"
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`Mark ${item.title} done`}
                    title="Mark done"
                    onClick={(e) => {
                      e.stopPropagation();
                      completeItem(item.id);
                    }}
                    className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-[5px] border-[1.75px] border-[#9AA5A0] bg-white text-transparent transition hover:border-[#1F4D45] hover:bg-[#EAF1EF] hover:text-[#1F4D45]"
                  >
                    <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2.5 6.2 5 8.7 9.5 3.5" />
                    </svg>
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-[#64716D]">
                      <span>{item.due_date ? `Scheduled · ${item.due_date}` : area ? "Ready to schedule" : "Capture"}</span>
                      <div className="flex items-center gap-2">
                        {!isToday && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              mutate(db().from("items").update({ due_date: today() }).eq("id", item.id));
                            }}
                            className="rounded-full border border-[#1F4D45]/40 bg-[#EAF1EF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1F4D45] hover:bg-[#1F4D45] hover:text-white"
                          >
                            + Today
                          </button>
                        )}
                        <span>{new Date(item.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
                      </div>
                    </div>
                    <div className="text-sm font-medium leading-snug text-[#0B2436]">{item.title}</div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {area && (
                        <span
                          style={{
                            color: `var(--area-${area.color})`,
                            backgroundColor: `color-mix(in srgb, var(--area-${area.color}) 14%, white)`,
                          }}
                          className="rounded-md px-2 py-0.5 text-[11px] font-medium"
                        >
                          {area.name}
                        </span>
                      )}
                      {item.est_min && (
                        <span className="rounded-md bg-[#F2F1ED] px-2 py-0.5 text-[11px] font-medium text-[#64716D]">
                          🕒 {item.est_min < 60 ? `${item.est_min}m` : item.est_min % 60 === 0 ? `${item.est_min / 60}h` : `${Math.floor(item.est_min / 60)}h ${item.est_min % 60}m`}
                        </span>
                      )}
                      {sug && (
                        <span className="inline-flex flex-wrap items-center gap-1 rounded-full bg-[#F8F5EF] px-2.5 py-0.5 text-[11px] font-medium text-[#0B2436]">
                          <span className="text-[#B69B6C]">✦</span>
                          <span>
                            {sug.type} · {sug.area}
                            {sug.project ? ` → ${sug.project}` : ""}
                            {sug.est_min ? ` · ${sug.est_min}m` : ""}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Right Pane: Triage Inspector */}
      <aside className={`${mobileDetailOpen ? "flex" : "hidden"} flex-col bg-[#FAFAF8] lg:flex`}>
        {selected ? (
          <>
            <header className="flex min-h-[64px] items-center justify-between gap-2 border-b border-[#E4E7E5] bg-white px-4 py-3 md:min-h-[72px] md:px-5 md:py-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileDetailOpen(false)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-[#E4E7E5] bg-[#F8F8F6] px-3 text-xs font-semibold text-[#0B2436] lg:hidden"
                >
                  ← Inbox
                </button>
                <span className="text-sm font-semibold text-[#0B2436]">Triage</span>
              </div>
              <button
                type="button"
                onClick={() => requestSuggestion(selected)}
                disabled={loadingSuggest}
                className="min-h-[38px] whitespace-nowrap rounded-full border border-[#B69B6C]/60 bg-[#F8F5EF] px-3 py-1 text-xs font-medium text-[#0B2436] hover:bg-[#F2ECE0] disabled:opacity-50 lg:min-h-0"
              >
                {loadingSuggest ? "Thinking…" : "✦ Suggest with Helm"}
              </button>
            </header>

            <div className="flex-1 space-y-5 overflow-y-auto p-4 md:p-5">
              <div>
                <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#64716D]">Title</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#E4E7E5] bg-white px-3.5 py-2.5 text-sm font-medium text-[#0B2436] outline-none focus:border-[#1F4D45]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#64716D]">
                  Description &amp; Context
                </label>
                <div className="rounded-xl border border-[#E4E7E5] bg-white p-3">
                  <RichText
                    key={selected.id}
                    value={notesHtml}
                    onChange={setNotesHtml}
                    label="Description"
                    placeholder="Add context, links, or dictate notes…"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#64716D]">Type</label>
                <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#E4E7E5] bg-white p-1">
                  {(
                    [
                      ["task", "Task"],
                      ["note", "Note"],
                      ["project", "Project"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTriageType(val)}
                      className={`min-h-[38px] whitespace-nowrap rounded-lg py-2 text-xs font-medium transition lg:min-h-0 ${
                        triageType === val ? "bg-[#0B2436] text-white" : "text-[#64716D] hover:bg-[#F3F6F5]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#64716D]">Area</label>
                  <select
                    value={areaId}
                    onChange={(e) => setAreaId(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[#E4E7E5] bg-white px-3 py-2 text-sm text-[#0B2436] outline-none focus:border-[#1F4D45]"
                  >
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                {triageType === "project" && (
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#64716D]">
                      Project
                    </label>
                    <select
                      value={projectId}
                      onChange={(e) => setProjectId(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-[#E4E7E5] bg-white px-3 py-2 text-sm text-[#0B2436] outline-none focus:border-[#1F4D45]"
                    >
                      <option value="">Choose project…</option>
                      {activeProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {triageType !== "note" && (
                <div className="space-y-3 rounded-xl border border-[#E4E7E5] bg-white p-3.5">
                  <div className="space-y-2">
                    <label htmlFor="triage-date" className="block text-[11px] font-semibold uppercase tracking-wide text-[#64716D]">
                      Date
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ["Today", today()],
                          ["Tomorrow", addDays(today(), 1)],
                          ["Next Week", nextMonday()],
                          ["Next Month", firstOfNextMonth()],
                          ["Someday", ""],
                        ] as const
                      ).map(([lbl, target]) => (
                        <button
                          key={lbl}
                          type="button"
                          onClick={() => setDueDate(target)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                            dueDate === target
                              ? "border-[#1F4D45] bg-[#EAF1EF] text-[#1F4D45]"
                              : "border-[#E4E7E5] bg-[#FAFAF8] text-[#64716D] hover:text-[#0B2436]"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <input
                      id="triage-date"
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="min-h-[44px] w-full rounded-lg border border-[#E4E7E5] bg-[#FAFAF8] px-3 py-2 text-sm text-[#0B2436] outline-none focus:border-[#1F4D45] focus:bg-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#64716D]">Time Estimate</span>
                    <div className="flex flex-wrap gap-1.5">
                      {[15, 30, 45, 60, 90, 120].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setEstMin(m)}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                            estMin === m
                              ? "border-[#1F4D45] bg-[#EAF1EF] text-[#1F4D45]"
                              : "border-[#E4E7E5] bg-[#FAFAF8] text-[#64716D] hover:text-[#0B2436]"
                          }`}
                        >
                          {m < 60 ? `${m}m` : m % 60 === 0 ? `${m / 60}h` : `${Math.floor(m / 60)}h ${m % 60}m`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#F3F6F5] p-1">
                    {(["once", "repeating", "ongoing"] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCadence(c)}
                        className={`min-h-[36px] rounded-md py-1.5 text-xs font-medium capitalize transition lg:min-h-0 ${
                          cadence === c ? "bg-white text-[#0B2436] shadow-xs" : "text-[#64716D]"
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <footer className="flex items-center justify-between gap-2 border-t border-[#E4E7E5] bg-white px-4 py-3.5 md:px-5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={discard}
                  disabled={saving}
                  className="min-h-[44px] rounded-lg px-2.5 py-2 text-xs font-medium text-[#B4422D] hover:bg-[#FCF2EF] lg:min-h-0"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!selected || saving) return;
                    await completeItem(selected.id);
                    const next = items.find((i) => i.id !== selected.id);
                    setSelectedId(next?.id ?? null);
                    if (!next) setMobileDetailOpen(false);
                  }}
                  disabled={saving}
                  className="min-h-[44px] rounded-lg border border-[#E4E7E5] bg-[#FAFAF8] px-3 py-2 text-xs font-medium text-[#0B2436] hover:border-[#1F4D45] hover:bg-[#EAF1EF] lg:min-h-0"
                >
                  ✓ Mark Done
                </button>
              </div>
              <button
                type="button"
                onClick={fileAndNext}
                disabled={saving}
                className="min-h-[44px] rounded-xl bg-[#1F4D45] px-5 py-2 text-xs font-semibold text-white hover:bg-[#286459] disabled:opacity-40 lg:min-h-0 lg:rounded-lg lg:px-4 lg:font-medium"
              >
                {saving ? "Filing…" : "File & Next ↵"}
              </button>
            </footer>
          </>
        ) : (
          <div className="hidden flex-1 place-items-center p-8 text-center text-sm text-[#64716D] lg:grid">
            Select an item to triage.
          </div>
        )}
      </aside>
    </div>
  );
}
