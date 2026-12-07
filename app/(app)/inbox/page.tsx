"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { HelmWorking } from "@/components/ui/helm-working";
import { HelmMark } from "@/components/brand/helm-logo";
import { useEffect, useState } from "react";
import { ORGANIZE_EVENT } from "@/components/capture-panel";
import { CompletedTasks, ItemList } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { GroupToggle, useGroupMode } from "@/components/area-badge";
import { DayCalendar, useMediaQuery } from "@/components/day-calendar";
import { useListPane } from "@/components/list-pane";
import { changed, convertItemToNote, db, mutate, showError, useAreas, useGoals, useItems, useProjects, useTriageProfiles } from "@/lib/data";
import { draftFromSuggestion, sameDraft, SuggestionRow, type TriageDraft } from "@/components/triage-suggestions";
import { suggestTriage, triageBatch, type TriageSuggestion } from "@/lib/integrations";
import { INBOX, isInbox, moveTask, useTaskDrop } from "@/lib/task-moves";
import type { Item } from "@/lib/types";
import { SimilarCard } from "@/components/similar-tasks";
import { findSimilar, type SimilarGroup } from "@/lib/merge";

export default function InboxPage() {
  const { areas } = useAreas();
  const { projects } = useProjects();
  const { goals } = useGoals();
  const { items: openItems, loading } = useItems();
  const [showAll, setShowAll] = useState(false);
  const [areaFilter, setAreaFilter] = useState("");
  const [editing, setEditing] = useState<Item | null>(null);
  const [organizing, setOrganizing] = useState(false);
  const [applying, setApplying] = useState(false);
  // Helm's guess per task (original) and what Apply will save (draft, editable in the row).
  const [suggestions, setSuggestions] = useState<Record<string, { suggestion: TriageSuggestion; original: TriageDraft; draft: TriageDraft }>>({});
  // Tasks Helm thinks are the same (merge) or belong together (chunk), from the same Organize.
  const [similar, setSimilar] = useState<SimilarGroup[]>([]);
  const [groupMode, setGroupMode] = useGroupMode("inbox");
  // On a Mac-sized screen the Inbox sits beside the calendar, as in Akiflow.
  const wide = useMediaQuery("(min-width: 1024px)");
  const pane = useListPane(wide);
  // A task dragged here from the calendar (or elsewhere) goes back to the Inbox.
  const inboxDrop = useTaskDrop((item) => void moveTask(item, INBOX, "Moved to Inbox"), { ignoreOwn: true });

  const inbox = openItems.filter(isInbox);
  const items = showAll ? openItems.filter((item) => !areaFilter || item.area_id === areaFilter) : inbox;
  const proposed = openItems.filter((item) => suggestions[item.id]);
  const openById = new Map(openItems.map((item) => [item.id, item]));
  const lookAlike = similar.filter((g) => g.ids.filter((id) => openById.has(id)).length >= 2);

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
    setOrganizing(true);
    try {
      const batch = only ?? inbox;
      // Looking for look-alikes is a second, independent call: if it fails, filing still works.
      const lookAlikes = item ? Promise.resolve(null) : findSimilar(batch).catch(() => null);
      const results = item ? [{ ...await suggestTriage(item.title), id: item.id }]
        : await triageBatch(batch.map(({ id, title }) => ({ id, title })));
      const groups = await lookAlikes;
      if (groups) setSimilar(groups);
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
    <div ref={pane.ref} style={pane.gridStyle} className={`lg:-m-8 lg:grid lg:h-[calc(100dvh-64px)] lg:grid-cols-[520px_minmax(0,1fr)] lg:overflow-hidden ${pane.gridClass}`}>
    <div style={pane.listStyle} className="mx-auto max-w-3xl space-y-4 lg:w-full lg:max-w-none lg:overflow-y-auto lg:px-6 lg:py-6 md:pt-2 lg:pt-6">
      <header className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-8 text-navy">{showAll ? "All Tasks" : "Inbox"}</h1>
          <p className="text-[13px] text-muted">
            {showAll ? "Every open task" : items.length ? `${items.length} to process` : "Nothing to process"}
            <span aria-hidden="true"> · </span>
            <button type="button" className="font-medium text-button hover:underline" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show Inbox" : "All Tasks"}
            </button>
          </p>
        </div>
        <div className="flex items-center gap-2">
        <GroupToggle mode={groupMode} onChange={setGroupMode} />
        <button type="button" aria-label="Organize with Helm" disabled={!inbox.length || organizing || applying} onClick={() => void organize()}
          className={buttonClass("secondary", "md", "h-11 md:h-10")}><HelmMark className="h-[18px] w-auto" />
          {organizing ? "Organizing…" : <><span className="max-sm:hidden">Organize with Helm</span><span className="sm:hidden">Organize</span></>}</button>
        </div>
      </header>

      {showAll && (
        <select aria-label="Filter by area" value={areaFilter} onChange={(event) => setAreaFilter(event.target.value)}
          className="min-h-11 max-w-full rounded-[var(--radius-control)] border border-line bg-white px-3 text-base">
          <option value="">All areas</option>
          {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
        </select>
      )}

      <RulesWaiting />
      {organizing && <HelmWorking label="Helm is organizing tasks…" />}
      {(proposed.length > 0 || lookAlike.length > 0) && (
        <section className="space-y-2 rounded-[var(--radius-card)] border border-line bg-white p-4" aria-label="Helm suggestions">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Helm suggestions</h2>
            {proposed.length > 0 && <button type="button" className="min-h-11 px-2 text-sm font-semibold text-button" disabled={applying}
              onClick={() => void applySuggestions(proposed)}>Apply all</button>}
            <button type="button" className="min-h-11 px-2 text-sm" disabled={applying} onClick={() => { setSuggestions({}); setSimilar([]); }}>Dismiss</button>
          </div>
          <p className="text-xs text-muted">Change anything before you apply it.</p>
          {lookAlike.length > 0 && (
            <div className="space-y-2 pb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Looks alike · {lookAlike.length}</h3>
              {lookAlike.map((g) => (
                <SimilarCard key={g.ids.join()} group={g} items={g.ids.map((id) => openById.get(id)).filter((i): i is Item => !!i)}
                  onDone={() => setSimilar((all) => all.filter((x) => x !== g))} />
              ))}
              {proposed.length > 0 && <h3 className="pt-2 text-xs font-semibold uppercase tracking-wide text-muted">Filing · {proposed.length}</h3>}
            </div>
          )}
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
        <ItemList items={items} areas={areas} onOpen={setEditing} activeId={editing?.id} grouped={groupMode === "area"} stackable
          empty={showAll ? "No open tasks." : "Inbox is empty."} />
      )}
      </div>
      <CompletedTasks areas={areas} onOpen={setEditing} activeId={editing?.id} />
    </div>
    {pane.divider}
    {wide && <DayCalendar className="flex h-full min-h-0" onOpenItem={setEditing} />}
    {/* Outside the list so a task opened from the calendar still shows while the list is tucked away. */}
    <ItemSheet item={editing} areas={areas} onClose={() => setEditing(null)} onSuggest={(item) => void organize(item)} />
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
