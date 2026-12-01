"use client";

import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { HelmWorking, HelmWorkingLabel } from "@/components/ui/helm-working";
import { useEffect, useState } from "react";
import { ORGANIZE_EVENT } from "@/components/capture-panel";
import { CompletedTasks, ItemList } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { GroupToggle, useGroupMode } from "@/components/area-badge";
import { DayCalendar, useMediaQuery } from "@/components/day-calendar";
import { changed, convertItemToNote, db, mutate, showError, useAreas, useGoals, useItems, useProjects, useTriageProfiles } from "@/lib/data";
import { draftFromSuggestion, sameDraft, SuggestionRow, type TriageDraft } from "@/components/triage-suggestions";
import { extractImageList, suggestTriage, triageBatch, type TriageSuggestion } from "@/lib/integrations";
import { INBOX, moveTask, useTaskDrop } from "@/lib/task-moves";
import type { Item } from "@/lib/types";

export default function InboxPage() {
  const { areas } = useAreas();
  const { projects } = useProjects();
  const { goals } = useGoals();
  const { items: openItems, loading } = useItems();
  const [showAll, setShowAll] = useState(false);
  const [areaFilter, setAreaFilter] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [applying, setApplying] = useState(false);
  // Helm's guess per task (original) and what Apply will save (draft, editable in the row).
  const [suggestions, setSuggestions] = useState<Record<string, { suggestion: TriageSuggestion; original: TriageDraft; draft: TriageDraft }>>({});
  const [groupMode, setGroupMode] = useGroupMode("inbox");
  // On a Mac-sized screen the Inbox sits beside the calendar, as in Akiflow.
  const wide = useMediaQuery("(min-width: 1024px)");
  // A task dragged here from the calendar (or elsewhere) goes back to the Inbox.
  const inboxDrop = useTaskDrop((item) => void moveTask(item, INBOX, "Moved to Inbox"), { ignoreOwn: true });

  const inbox = openItems.filter((item) => !item.due_date && !item.block_id);
  const items = showAll ? openItems.filter((item) => !areaFilter || item.area_id === areaFilter) : inbox;
  const proposed = openItems.filter((item) => suggestions[item.id]);

  async function saveBulk(event: React.FormEvent) {
    event.preventDefault();
    const titles = bulkText.split("\n").map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").trim()).filter(Boolean);
    if (!titles.length || bulkSaving) return;
    setBulkSaving(true);
    try {
      const saved = await mutate(db().from("items").insert(titles.map((title) => ({ title }))));
      if (!saved) return;
      setBulkText("");
      setBulkOpen(false);
    } finally {
      setBulkSaving(false);
    }
  }

  async function readPhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setExtracting(true);
    try {
      const lines = await extractImageList(file);
      if (lines.length) setBulkText((text) => [text, ...lines].filter(Boolean).join("\n"));
      else showError("No tasks were found in the photo.");
    } catch {
      showError("Could not read the photo.");
    } finally {
      input.value = "";
      setExtracting(false);
    }
  }

  // Quick Capture's "Organize" saves the tasks, then opens the Inbox with their ids to organize just those.
  const [organizeRequest, setOrganizeRequest] = useState<string[] | null>(null);
  useEffect(() => {
    const ids = new URLSearchParams(window.location.search).get("organize");
    if (ids) {
      setOrganizeRequest(ids.split(",").filter(Boolean));
      window.history.replaceState(null, "", "/inbox");
    }
    const onOrganize = (event: Event) => setOrganizeRequest((event as CustomEvent<string[]>).detail);
    window.addEventListener(ORGANIZE_EVENT, onOrganize);
    return () => window.removeEventListener(ORGANIZE_EVENT, onOrganize);
  }, []);
  useEffect(() => {
    if (!organizeRequest || organizing) return;
    const targets = inbox.filter((item) => organizeRequest.includes(item.id));
    if (!targets.length) return;
    setOrganizeRequest(null);
    void organize(undefined, targets);
  }, [inbox, organizeRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  async function organize(item?: Item, only?: Item[]) {
    if (organizing || applying) return;
    setMenuOpen(false);
    setOrganizing(true);
    try {
      const results = item ? [{ ...await suggestTriage(item.title), id: item.id }]
        : await triageBatch((only ?? inbox).map(({ id, title }) => ({ id, title })));
      if (!results.length) showError("Helm did not return any suggestions.");
      const byId = new Map(openItems.map((open) => [open.id, open]));
      setSuggestions((existing) => ({
        ...existing,
        ...Object.fromEntries(results.flatMap((result) => {
          const target = result.id ? byId.get(result.id) : undefined;
          if (!target) return [];
          const original = draftFromSuggestion(target, result, areas, projects, goals);
          return [[target.id, { suggestion: result, original, draft: original }]];
        })),
      }));
    } catch {
      showError("Could not organize these tasks. Try again.");
    } finally {
      setOrganizing(false);
    }
  }

  function editDraft(id: string, draft: TriageDraft) {
    setSuggestions((existing) => (existing[id] ? { ...existing, [id]: { ...existing[id], draft } } : existing));
  }

  /** A draft as names, the way the model reads it back next time. */
  function named(draft: TriageDraft) {
    const [kind, id] = draft.target.split(":");
    const area = areas.find((a) => a.id === draft.areaId)?.name ?? null;
    if (draft.type === "note") return { type: "note", area };
    const target = kind === "p" ? projects.find((p) => p.id === id)?.title : kind === "g" ? goals.find((g) => g.id === id)?.goal : null;
    return { type: "task", area, target: target ?? null, est_min: draft.estMin };
  }

  async function applySuggestions(targets: Item[]) {
    if (applying) return;
    setApplying(true);
    const applied: Record<string, unknown>[] = [];
    try {
      for (const item of targets) {
        const entry = suggestions[item.id];
        if (!entry) continue;
        const { draft } = entry;
        const [kind, targetId] = draft.target.split(":");
        const projectId = kind === "p" ? targetId : null;
        const goalId = kind === "g" ? targetId : projectId ? goals.find((goal) => goal.project_id === projectId)?.id ?? null : null;
        const ok = draft.type === "note"
          ? await convertItemToNote(item.id, item.title, item.notes, draft.areaId)
          : !(await db().from("items").update({
              area_id: draft.areaId,
              project_id: projectId,
              goal_id: goalId,
              // A role belongs to one area, so it goes when the area changes.
              ...(draft.areaId !== item.area_id ? { role_id: null } : {}),
              est_min: draft.estMin,
            }).eq("id", item.id).is("done_at", null).then(({ error }) => {
              if (error) showError(error.message);
              return error;
            }));
        if (!ok) continue;
        setSuggestions(({ [item.id]: _, ...remaining }) => remaining);
        applied.push({
          item_id: draft.type === "note" ? null : item.id,
          title: item.title.slice(0, 500),
          suggested: named(entry.original),
          chosen: named(draft),
          edited: !sameDraft(draft, entry.original),
        });
      }
      // Helm learns from these on the next Organize. Losing one is harmless, so a failure stays quiet.
      if (applied.length) await db().from("triage_feedback").insert(applied);
      changed();
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="lg:-m-8 lg:grid lg:h-[calc(100dvh-64px)] lg:grid-cols-[minmax(420px,1fr)_minmax(460px,1.15fr)] lg:overflow-hidden">
    <div className="mx-auto max-w-3xl space-y-4 lg:w-full lg:max-w-none lg:overflow-y-auto lg:border-r lg:border-line lg:px-6 lg:py-6 md:pt-2 lg:pt-6">
      <header className="relative flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-8 text-navy">{showAll ? "All Tasks" : "Inbox"}</h1>
          <p className="text-[13px] text-muted">{showAll ? "Every open task" : items.length ? `${items.length} to process` : "Nothing to process"}</p>
        </div>
        <div className="flex items-center gap-2">
        <GroupToggle mode={groupMode} onChange={setGroupMode} />
        <button type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}
          className={buttonClass("secondary", "md", "h-11 md:h-10")}><SlidersHorizontal className="size-4" aria-hidden="true" />Options</button>
        </div>
        {menuOpen && (
          <div className="absolute right-0 top-full z-20 mt-1 grid min-w-52 rounded-[var(--radius-card)] border border-line bg-white p-1 shadow-[0_12px_32px_rgba(11,36,54,0.14)]">
            <button className="min-h-11 rounded-[var(--radius-control)] px-3 text-left text-sm font-medium text-navy hover:bg-surface-muted" type="button" onClick={() => {
              setShowAll(!showAll);
              setMenuOpen(false);
            }}>{showAll ? "Show Inbox" : "All Tasks"}</button>
            <button className="min-h-11 rounded-[var(--radius-control)] px-3 text-left text-sm font-medium text-navy hover:bg-surface-muted" type="button" onClick={() => {
              setBulkOpen(true);
              setMenuOpen(false);
            }}>Bulk Capture</button>
            <button className="min-h-11 rounded-[var(--radius-control)] px-3 text-left text-sm font-medium text-navy hover:bg-surface-muted disabled:opacity-50" type="button"
              disabled={!inbox.length || organizing || applying} onClick={() => void organize()}>Organize Inbox with Helm</button>
          </div>
        )}
      </header>

      {showAll && (
        <select aria-label="Filter by area" value={areaFilter} onChange={(event) => setAreaFilter(event.target.value)}
          className="min-h-11 max-w-full rounded-[var(--radius-control)] border border-line bg-white px-3 text-base">
          <option value="">All areas</option>
          {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
        </select>
      )}

      {bulkOpen && (
        <form onSubmit={saveBulk} className="space-y-3 rounded-[var(--radius-card)] border border-line bg-white p-4">
          <label className="block text-sm font-semibold">
            Bulk Capture
            <textarea rows={5} value={bulkText} onChange={(event) => setBulkText(event.target.value)}
              placeholder="One task per line" className="mt-2 w-full rounded-lg border border-line bg-bg p-3 text-base font-normal" />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-line px-3 text-sm focus-within:outline">
              {extracting ? <HelmWorkingLabel label="Reading photo…" /> : "Photo list"}
              <input aria-label="Upload photo list" type="file" accept="image/*" capture="environment" disabled={extracting}
                onChange={readPhoto} className="sr-only" />
            </label>
            <button type="button" disabled={bulkSaving} onClick={() => setBulkOpen(false)} className="min-h-11 px-3 text-sm">Close</button>
            <button type="submit" disabled={bulkSaving || extracting || !bulkText.trim()}
              className={buttonClass("primary", "lg")}>
              {bulkSaving ? "Saving…" : "Add to Inbox"}
            </button>
          </div>
        </form>
      )}

      <RulesWaiting />
      {organizing && <HelmWorking label="Helm is organizing tasks…" />}
      {proposed.length > 0 && (
        <section className="space-y-2 rounded-[var(--radius-card)] border border-line bg-white p-4" aria-label="Helm suggestions">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Helm suggestions</h2>
            <button type="button" className="min-h-11 px-2 text-sm font-semibold text-button" disabled={applying}
              onClick={() => void applySuggestions(proposed)}>Apply all</button>
            <button type="button" className="min-h-11 px-2 text-sm" disabled={applying} onClick={() => setSuggestions({})}>Dismiss</button>
          </div>
          <p className="text-xs text-muted">Change anything before you apply it.</p>
          <ul className="divide-y divide-line">
            {proposed.map((item) => (
              <SuggestionRow key={item.id} item={item} draft={suggestions[item.id].draft} original={suggestions[item.id].original}
                areas={areas} projects={projects} goals={goals} disabled={applying}
                onChange={(draft) => editDraft(item.id, draft)} onApply={() => void applySuggestions([item])} />
            ))}
          </ul>
        </section>
      )}

      <div {...(showAll ? {} : inboxDrop.props)} aria-label="Inbox tasks"
        className="rounded-xl data-[drop-over]:outline-2 data-[drop-over]:outline-offset-4 data-[drop-over]:outline-dashed data-[drop-over]:outline-primary">
      {loading ? <p role="status" className="text-sm text-muted">Loading tasks…</p> : (
        <ItemList items={items} areas={areas} onOpen={setEditing} activeId={editing?.id} grouped={groupMode === "area"}
          empty={showAll ? "No open tasks." : "Inbox is empty."} />
      )}
      </div>
      <CompletedTasks areas={areas} onOpen={setEditing} activeId={editing?.id} />
      <ItemSheet item={editing} areas={areas} onClose={() => setEditing(null)} onSuggest={(item) => void organize(item)} />
    </div>
    {wide && <DayCalendar className="flex h-full min-h-0" onOpenItem={setEditing} />}
    </div>
  );
}

/** Nudge when Helm has drafted filing rules that are waiting for review (they do nothing until approved). */
function RulesWaiting() {
  const { profiles } = useTriageProfiles();
  const draft = profiles.find((p) => p.status === "draft");
  if (!draft) return null;
  return (
    <Link href="/settings#rules" className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-primary/30 bg-primary-soft px-4 py-3 text-[13px] text-navy hover:border-primary">
      <span>Helm drafted {draft.rules.length} filing {draft.rules.length === 1 ? "rule" : "rules"} from your choices. They do nothing until you approve them.</span>
      <span className="shrink-0 font-semibold text-primary-hover">Review</span>
    </Link>
  );
}
