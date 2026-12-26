"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { AskChat, AskTitle } from "@/components/ask-helm";
import { AddProjectAction } from "@/components/add-project-action";
import { CoachShareDialog } from "@/components/coach-share";
import { ItemSheet } from "@/components/item-sheet";
import { MicButton, VoiceProblem } from "@/components/mic-button";
import { EditText } from "@/components/plan-ui";
import { ProjectActionGroups } from "@/components/project-actions";
import { RoleSelect } from "@/components/role-ui";
import { HelmWheel } from "@/components/ui/helm-working";
import { changed, completeItem, db, mutate } from "@/lib/data";
import { today } from "@/lib/dates";
import { findIdeas, groupIdeas, type IdeaSuggestion } from "@/lib/integrations";
import { monthDay } from "@/lib/plan-view";
import { buildProjectBatches, buildTimelineGrid, suggestTimelineDates, type ProjectBatch } from "@/lib/project-timeline";
import { deleteTask } from "@/lib/task-moves";
import type { Area, ChunkOrder, Goal, Item, Milestone, Project } from "@/lib/types";
import { useAutosave } from "@/lib/use-autosave";
import { useDraft } from "@/lib/use-draft";
import { useUnfinished } from "@/lib/unfinished";
import { useVoice } from "@/lib/use-voice";
import { transcriptLines } from "@/components/capture-panel";

type Tab = "ideas" | "timeline";

const isMust = (i: Item) => !i.idea && !i.maybe;
const isOpen = (i: Item) => !i.done_at;
const isScheduled = (i: Item) => Boolean(i.due_date || i.spec?.discipline_id);

/** "10 weeks from today", "3 days from today", "2 weeks ago". */
function weeksLeft(by: string | null) {
  if (!by) return null;
  const days = Math.round(
    (new Date(`${by}T12:00:00`).getTime() - new Date(`${today()}T12:00:00`).getTime()) / 86_400_000,
  );
  if (days === 0) return "Today";
  const abs = Math.abs(days);
  const n = abs >= 14 ? Math.round(abs / 7) : abs;
  const unit = abs >= 14 ? "week" : "day";
  return `${n} ${unit}${n === 1 ? "" : "s"} ${days > 0 ? "from today" : "ago"}`;
}

const saveItem = (id: string, patch: Partial<Item>) => mutate(db().from("items").update(patch).eq("id", id), "items");

export function ProjectWorkspace({
  project,
  goal,
  areas,
  items,
  milestones,
  itemsLoading,
}: {
  project: Project;
  goal: Goal | undefined;
  areas: Area[];
  items: Item[];
  milestones: Milestone[];
  itemsLoading: boolean;
}) {
  const router = useRouter();
  const t = today();

  const { draft: title, setDraft: setTitle, field: titleField } = useDraft(project.title);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [details, setDetails] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [openItem, setOpenItem] = useState<Item | null>(null);

  // Idea dump state
  const [ideaText, setIdeaText] = useState("");
  const [findingIdeas, setFindingIdeas] = useState(false);
  const [foundIdeas, setFoundIdeas] = useState<{ ideas: IdeaSuggestion[]; searched: boolean } | null>(null);
  const [addedSuggestions, setAddedSuggestions] = useState<Set<string>>(new Set());

  // Batches state
  const [grouping, setGrouping] = useState(false);
  const [groupNote, setGroupNote] = useState<string | null>(null);
  const [addingBatch, setAddingBatch] = useState(false);
  const [newBatchName, setNewBatchName] = useState("");
  const [batchDrafts, setBatchDrafts] = useState<Record<string, string>>({});

  // Timeline proposed dates state
  const [proposedDates, setProposedDates] = useState<Record<string, string>>({});
  const [schedulingAll, setSchedulingAll] = useState(false);

  useEffect(() => setLoadedId(project.id), [project.id]);

  const titleSave = useAutosave(title, loadedId === project.id ? project.title : undefined, async (v) => {
    if (!v.trim() || v.trim() === project.title) return;
    if (!(await mutate(db().from("projects").update({ title: v.trim() }).eq("id", project.id), "projects"))) {
      throw new Error("not saved");
    }
  });

  const area = useMemo(() => areas.find((a) => a.id === project.area_id), [areas, project.area_id]);
  const openItems = useMemo(() => items.filter(isOpen), [items]);
  const looseIdeas = useMemo(() => openItems.filter((i) => i.idea), [openItems]);
  const decidedItems = useMemo(() => items.filter((i) => !i.idea), [items]);
  const openDecided = useMemo(() => openItems.filter((i) => !i.idea), [openItems]);
  const musts = useMemo(() => items.filter(isMust), [items]);
  const doneCount = useMemo(() => musts.filter((i) => Boolean(i.done_at)).length, [musts]);
  const totalCount = musts.length;
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  // Choose initial tab once items finish loading: Timeline if already scheduled with no loose ideas; else Ideas & batches.
  useEffect(() => {
    if (itemsLoading || tab !== null) return;
    const hasScheduledMusts = openDecided.some((i) => !i.maybe && isScheduled(i));
    setTab(hasScheduledMusts && looseIdeas.length === 0 ? "timeline" : "ideas");
  }, [itemsLoading, tab, openDecided, looseIdeas.length]);

  const activeTab: Tab = tab ?? "ideas";

  const { batches, ungrouped } = useMemo(
    () => buildProjectBatches(project, openDecided, proposedDates),
    [project, openDecided, proposedDates],
  );

  const unscheduledMusts = useMemo(() => {
    const ordered = [
      ...batches.filter((b) => !b.isMaybe).flatMap((b) => b.items),
      ...ungrouped,
    ];
    return ordered.filter((i) => !i.done_at && !i.maybe && !isScheduled(i));
  }, [batches, ungrouped]);

  const maybeBatches = useMemo(() => batches.filter((b) => b.isMaybe), [batches]);
  const grid = useMemo(() => buildTimelineGrid(batches, t), [batches, t]);

  function flashSaved() {
    setSavedMsg("Saved");
    setTimeout(() => setSavedMsg((cur) => (cur === "Saved" ? null : cur)), 1600);
  }

  async function updateProject(patch: Partial<Project>) {
    if (await mutate(db().from("projects").update(patch).eq("id", project.id), "projects")) flashSaved();
  }

  async function updateGoal(patch: { goal?: string; role_id?: string | null }) {
    if (goal && (await mutate(db().from("goals").update(patch).eq("id", goal.id), "goals"))) flashSaved();
  }

  async function removeProject() {
    if (await mutate(db().from("projects").delete().eq("id", project.id), "projects")) router.push("/projects");
  }

  // --- Idea dump actions ---

  async function addIdea(rawTitle: string, extra: Partial<Item> = {}) {
    const clean = rawTitle.trim().slice(0, 500);
    if (!clean) return false;
    return mutate(
      db()
        .from("items")
        .insert({ title: clean, area_id: project.area_id, project_id: project.id, idea: true, ...extra }),
      "items",
    );
  }

  async function submitIdeas(raw: string) {
    const lines = raw
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    let added = false;
    for (const line of lines) {
      if (await addIdea(line)) added = true;
    }
    if (added) setIdeaText("");
  }

  /** Spoken ideas are added right away. If that fails, or something is half typed, no words are lost. */
  const voice = useVoice({
    place: `ideas:${project.id}`,
    shown: activeTab === "ideas",
    onText: async (spoken) => {
      const ideas = spoken.length > 500 ? transcriptLines(spoken) : [spoken];
      const left: string[] = [];
      for (const idea of ideas) if (!(await addIdea(idea))) left.push(idea);
      if (left.length) setIdeaText((cur) => [cur.trim(), ...left].filter(Boolean).join(" "));
    },
  });
  useUnfinished(activeTab === "ideas" && !!ideaText.trim());

  async function handleFindIdeas() {
    setFindingIdeas(true);
    try {
      setFoundIdeas(await findIdeas(project.id));
    } catch {
      /* error shown globally */
    }
    setFindingIdeas(false);
  }

  async function takeSuggestion(s: IdeaSuggestion) {
    const notes = [s.why, s.source_url ? `Source: ${s.source_title ? `${s.source_title} ` : ""}${s.source_url}` : ""]
      .filter(Boolean)
      .join("\n");
    if (await addIdea(s.title, { source: "Helm idea", notes: notes || null })) {
      setAddedSuggestions((cur) => new Set(cur).add(s.title));
    }
  }

  // --- Batch actions ---

  async function handleSuggestBatches() {
    const allOpen = openItems;
    if (allOpen.length === 0) return;
    setGrouping(true);
    try {
      // Promote loose ideas so /api/ai/project/group groups every captured idea seamlessly.
      const looseIds = allOpen.filter((i) => i.idea).map((i) => i.id);
      if (looseIds.length > 0) {
        await mutate(db().from("items").update({ idea: false }).in("id", looseIds), "items");
      }
      const plan = await groupIdeas(project.id);
      setGroupNote(plan.note || null);
      const savedMap = new Map((project.chunk_order ?? []).map((p) => [p.name.toLowerCase(), p]));
      const nextOrder: ChunkOrder[] = plan.groups.map((g) => ({
        ...savedMap.get(g.name.toLowerCase()),
        name: g.name.trim(),
        why: g.why ?? "",
      }));
      for (const g of plan.groups) {
        if (g.ids.length > 0) {
          await mutate(
            db().from("items").update({ chunk: g.name.trim(), idea: false, seq: null, waits_on: null }).in("id", g.ids),
            "items",
          );
        }
      }
      await mutate(db().from("projects").update({ chunk_order: nextOrder }).eq("id", project.id), "projects");
      changed(["items", "projects"]);
    } catch {
      /* error shown globally */
    }
    setGrouping(false);
  }

  async function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    const name = newBatchName.trim().slice(0, 80);
    if (!name) return;
    const existing = project.chunk_order ?? [];
    if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      setNewBatchName("");
      setAddingBatch(false);
      return;
    }
    const nextOrder: ChunkOrder[] = [...existing, { name, why: "" }];
    if (await mutate(db().from("projects").update({ chunk_order: nextOrder }).eq("id", project.id), "projects")) {
      setNewBatchName("");
      setAddingBatch(false);
    }
  }

  async function toggleBatchPriority(batch: ProjectBatch) {
    if (batch.items.length === 0) return;
    const ids = batch.items.map((i) => i.id);
    const nextMaybe = !batch.isMaybe;
    await mutate(
      db()
        .from("items")
        .update(nextMaybe ? { maybe: true, idea: false, seq: null, waits_on: null } : { maybe: false, idea: false })
        .in("id", ids),
      "items",
    );
  }

  async function moveBatch(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= batches.length) return;
    const order: ChunkOrder[] = batches.map((b) => {
      const existing = (project.chunk_order ?? []).find((c) => c.name === b.name);
      return existing ?? { name: b.name, why: b.why ?? "" };
    });
    [order[index], order[target]] = [order[target], order[index]];
    await updateProject({ chunk_order: order });
  }

  async function renameBatch(oldName: string, nextRaw: string) {
    const nextName = nextRaw.trim().slice(0, 80);
    if (!nextName || nextName === oldName) return;
    await mutate(db().from("items").update({ chunk: nextName }).eq("project_id", project.id).eq("chunk", oldName), "items");
    const nextOrder = (project.chunk_order ?? []).map((c) => ({
      ...(c.name === oldName ? { ...c, name: nextName } : c),
      ...(c.waits_on ? { waits_on: c.waits_on.map((w) => (w === oldName ? nextName : w)) } : {}),
    }));
    await updateProject({ chunk_order: nextOrder });
  }

  async function deleteBatch(name: string) {
    await mutate(db().from("items").update({ chunk: null }).eq("project_id", project.id).eq("chunk", name), "items");
    const nextOrder = (project.chunk_order ?? []).filter((c) => c.name !== name);
    await updateProject({ chunk_order: nextOrder });
  }

  async function addItemToBatch(batch: ProjectBatch) {
    const text = (batchDrafts[batch.name] ?? "").trim().slice(0, 500);
    if (!text) return;
    const ok = await mutate(
      db()
        .from("items")
        .insert({
          title: text,
          area_id: project.area_id,
          project_id: project.id,
          chunk: batch.name,
          idea: false,
          maybe: batch.isMaybe,
        }),
      "items",
    );
    if (ok) setBatchDrafts((cur) => ({ ...cur, [batch.name]: "" }));
  }

  // --- Timeline actions ---

  function handleSuggestDates() {
    const next = suggestTimelineDates(openDecided, project, t);
    setProposedDates((cur) => ({ ...cur, ...next }));
  }

  async function scheduleSingleTask(item: Item) {
    const date = proposedDates[item.id] || suggestTimelineDates([item], project, t)[item.id] || t;
    const ok = await saveItem(item.id, {
      due_date: date,
      due_time: item.spec?.at ?? null,
      due_window: null,
      someday: false,
      idea: false,
      maybe: false,
    });
    if (ok) {
      setProposedDates((cur) => {
        const next = { ...cur };
        delete next[item.id];
        return next;
      });
    }
  }

  async function scheduleAllMusts() {
    if (unscheduledMusts.length === 0) return;
    setSchedulingAll(true);
    const fallback = suggestTimelineDates(openDecided, project, t);
    for (const item of unscheduledMusts) {
      const date = proposedDates[item.id] || fallback[item.id];
      if (!date) continue;
      await saveItem(item.id, {
        due_date: date,
        due_time: item.spec?.at ?? null,
        due_window: null,
        someday: false,
        idea: false,
        maybe: false,
      });
    }
    setProposedDates({});
    changed("items");
    setSchedulingAll(false);
  }

  const readyToAddCount = unscheduledMusts.length;
  const totalCaptured = looseIdeas.length + openDecided.length;

  return (
    <div className="mx-auto max-w-4xl xl:-my-8 xl:-mr-8 xl:grid xl:max-w-none xl:grid-cols-[minmax(0,1fr)_377px] xl:gap-x-8">
      <div className="min-w-0 space-y-5 pb-12 xl:py-8">
        {/* Top breadcrumb & controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
            <Link href="/projects" aria-label="All Projects" className="hover:text-primary">
              Projects
            </Link>
            <span aria-hidden="true">/</span>
            <span className="truncate text-navy/70">{area?.name ?? "General"}</span>
          </nav>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {savedMsg && <span className="font-semibold text-primary">✓ {savedMsg}</span>}
            <select
              aria-label="Area"
              value={project.area_id}
              onChange={(e) => void updateProject({ area_id: e.target.value })}
              className="h-8 rounded-full border border-line bg-white px-3 text-xs font-medium text-navy outline-none focus:border-primary"
            >
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setDetails((d) => !d)}
              aria-expanded={details}
              className="h-8 rounded-full border border-line bg-white px-3 text-xs font-semibold text-navy hover:border-primary md:hidden"
            >
              Details {details ? "▴" : "▾"}
            </button>
            <div className={`${details ? "flex" : "hidden"} w-full flex-wrap items-center gap-2 md:flex md:w-auto`}>
              <select
                aria-label="Status"
                value={project.status}
                onChange={(e) => void updateProject({ status: e.target.value as Project["status"] })}
                className="h-8 rounded-full border border-line bg-white px-3 text-xs font-medium capitalize text-navy outline-none focus:border-primary"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="done">Done</option>
              </select>
              <label className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs text-muted">
                <span>Started</span>
                <input
                  type="date"
                  aria-label="Start date"
                  value={project.start_date ?? ""}
                  onChange={(e) => void updateProject({ start_date: e.target.value || null })}
                  className="bg-transparent text-xs font-medium text-navy outline-none"
                />
              </label>
              <Link
                href={`/print/projects/${project.id}`}
                target="_blank"
                className="inline-flex h-8 items-center rounded-full border border-line bg-white px-3 text-xs font-semibold text-navy hover:border-primary"
              >
                Export PDF
              </Link>
            </div>
            <button
              type="button"
              onClick={() => setSharing(true)}
              className={`h-8 rounded-full px-3 text-xs font-semibold ${
                project.coach_shared
                  ? "border border-[var(--success)] bg-[var(--success-bg)] text-[var(--success)]"
                  : "border border-line bg-white text-navy hover:border-primary"
              }`}
            >
              {project.coach_shared ? "✓ Shared with coach" : "Share with coach"}
            </button>
          </div>
        </div>

        {/* Title row + top-right CTA */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <textarea
              aria-label="Project title"
              rows={1}
              value={title}
              ref={(el) => {
                titleField.current = el;
                if (el) {
                  el.style.height = "auto";
                  el.style.height = `${el.scrollHeight}px`;
                }
              }}
              onChange={(e) => {
                setTitle(e.target.value.replace(/\n/g, " "));
                e.target.style.height = "auto";
                e.target.style.height = `${e.target.scrollHeight}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              onBlur={() => void titleSave.flush()}
              className="block w-full resize-none overflow-hidden bg-transparent text-[26px] font-bold leading-tight tracking-[-0.02em] text-navy outline-none md:text-[32px]"
            />
          </div>

          {activeTab === "ideas" ? (
            <button
              type="button"
              onClick={() => setTab("timeline")}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-white shadow-[0_2px_8px_rgba(23,101,192,0.22)] hover:bg-[var(--primary-hover)]"
            >
              <ArrowRight className="size-4" aria-hidden="true" />
              Review timeline
            </button>
          ) : readyToAddCount > 0 ? (
            <button
              type="button"
              disabled={schedulingAll}
              onClick={() => void scheduleAllMusts()}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-white shadow-[0_2px_8px_rgba(23,101,192,0.22)] hover:bg-[var(--primary-hover)] disabled:opacity-50"
            >
              <Plus className="size-4" aria-hidden="true" />
              {schedulingAll ? "Adding…" : `Add ${readyToAddCount} task${readyToAddCount === 1 ? "" : "s"}`}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setTab("ideas")}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold text-navy hover:border-primary"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Ideas &amp; batches
            </button>
          )}
        </div>

        {/* Two pill tabs */}
        <div role="tablist" aria-label="Project views" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "ideas"}
            onClick={() => setTab("ideas")}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition ${
              activeTab === "ideas"
                ? "bg-[#D8EAFC] text-primary"
                : "border border-line bg-white text-muted hover:border-primary/40 hover:text-navy"
            }`}
          >
            Ideas &amp; batches
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "timeline"}
            onClick={() => setTab("timeline")}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition ${
              activeTab === "timeline"
                ? "bg-[#D8EAFC] text-primary"
                : "border border-line bg-white text-muted hover:border-primary/40 hover:text-navy"
            }`}
          >
            <Calendar className="size-3.5" aria-hidden="true" />
            Timeline
          </button>
        </div>

        {/* Goal box: holds the result and its date (always on top across both tabs) */}
        <section
          aria-labelledby="project-goal-heading"
          className="rounded-[20px] border border-[#D4E4F7] bg-[#EDF4FC] p-4 md:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="project-goal-heading"
              className="text-[11px] font-bold uppercase tracking-[0.08em] text-primary"
            >
              {activeTab === "timeline" && readyToAddCount > 0 ? "Helm's proposed plan" : "Project goal"}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-semibold text-navy shadow-[0_1px_2px_rgba(16,35,55,0.04)]">
                <span className="text-muted">By</span>
                <input
                  id="project-by-when"
                  type="date"
                  aria-label="By when"
                  value={project.finish_date ?? ""}
                  onChange={(e) => void updateProject({ finish_date: e.target.value || null })}
                  className="bg-transparent text-xs font-semibold text-navy outline-none"
                />
              </label>
              {weeksLeft(project.finish_date) && (
                <span className="rounded-full bg-white/80 px-2.5 py-1 text-xs font-semibold text-navy">
                  {weeksLeft(project.finish_date)}
                </span>
              )}
            </div>
          </div>

          {activeTab === "timeline" && readyToAddCount > 0 ? (
            <>
              <p className="mt-2 text-lg font-bold tracking-[-0.01em] text-navy md:text-xl">
                Schedule the Musts. Keep the Maybes parked.
              </p>
              {goal && (
                <div className="mt-1">
                  <EditText
                    key={goal.id}
                    value={goal.goal}
                    onSave={(v) => v.trim() && v.trim() !== goal.goal && void updateGoal({ goal: v.trim() })}
                    label="Project goal"
                    placeholder="What does it look like when you've got it?"
                    wrap
                    className="w-full bg-transparent text-sm text-muted outline-none focus:text-navy"
                  />
                </div>
              )}
            </>
          ) : (
            <>
              {goal && (
                <div className="mt-2">
                  <EditText
                    key={goal.id}
                    value={goal.goal}
                    onSave={(v) => v.trim() && v.trim() !== goal.goal && void updateGoal({ goal: v.trim() })}
                    label="Project goal"
                    placeholder="What does it look like when you've got it?"
                    wrap
                    className="w-full bg-transparent text-lg font-bold leading-snug tracking-[-0.01em] text-navy outline-none md:text-[20px]"
                  />
                </div>
              )}
              {totalCount === 0 && (
                <p className="mt-1 text-sm text-muted">
                  Get the ideas out of your head first. You don&apos;t have to decide what to do yet.
                </p>
              )}
            </>
          )}

          {(totalCount > 0 || goal) && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {totalCount > 0 && (
                <>
                  <div className="h-2 min-w-36 flex-1 overflow-hidden rounded-full bg-white">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-primary">
                    {doneCount} of {totalCount} musts done ({pct}%)
                  </span>
                </>
              )}
              {goal && (
                <RoleSelect
                  areaId={project.area_id}
                  value={goal.role_id}
                  onChange={(role_id) => void updateGoal({ role_id })}
                  className="h-8 rounded-full border border-line bg-white px-3 text-xs font-medium text-navy outline-none focus:border-primary"
                />
              )}
            </div>
          )}
        </section>

        {/* ================= TAB 1: IDEAS & BATCHES ================= */}
        {activeTab === "ideas" && (
          <div className="space-y-6">
            {/* Idea dump card */}
            <section
              aria-labelledby="idea-dump-heading"
              className="rounded-[20px] border border-line bg-white p-4 shadow-[0_1px_3px_rgba(16,35,55,0.03)] md:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="idea-dump-heading" className="text-lg font-bold tracking-[-0.01em] text-navy">
                    Idea dump
                  </h2>
                  <p className="text-xs text-muted">
                    {totalCaptured} captured · No priority required
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <MicButton label="ideas" voice={voice} />
                  <button
                    type="button"
                    disabled={findingIdeas}
                    onClick={() => void handleFindIdeas()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-soft px-3.5 text-xs font-semibold text-primary hover:bg-[#D8EAFC] disabled:opacity-50"
                  >
                    {findingIdeas ? (
                      <>
                        <HelmWheel /> Finding ideas…
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        Find ideas with Helm
                      </>
                    )}
                  </button>
                </div>
              </div>

              <VoiceProblem voice={voice} className="mt-3" />

              {/* Input bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitIdeas(ideaText);
                }}
                className="mt-4 flex items-center gap-2 rounded-2xl border border-line bg-bg px-3.5 py-2 focus-within:border-primary focus-within:bg-white"
              >
                <Plus className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <input
                  value={ideaText}
                  onChange={(e) => setIdeaText(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData("text");
                    if (pasted.includes("\n")) {
                      e.preventDefault();
                      void submitIdeas(pasted);
                    }
                  }}
                  maxLength={500}
                  aria-label="Add an idea"
                  placeholder="Type, paste, or dictate ideas. Put each idea on its own line."
                  className="min-h-9 min-w-0 flex-1 bg-transparent text-base text-navy outline-none placeholder:text-muted md:text-sm"
                />
                <button
                  type="submit"
                  disabled={!ideaText.trim()}
                  aria-label="Add idea"
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-white hover:bg-[var(--primary-hover)] disabled:opacity-35"
                >
                  <ArrowUp className="size-4" aria-hidden="true" />
                </button>
              </form>

              {/* Loose ideas 2-column bulleted list */}
              {looseIdeas.length > 0 ? (
                <ul
                  aria-label="Ideas"
                  className="mt-4 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2"
                >
                  {looseIdeas.map((item) => (
                    <li
                      key={item.id}
                      className="group flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-bg"
                    >
                      <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                      <EditText
                        value={item.title}
                        label={`Idea: ${item.title}`}
                        wrap
                        onSave={(v) => v.trim() && v.trim() !== item.title && void saveItem(item.id, { title: v.trim() })}
                        className="min-w-0 flex-1 bg-transparent text-sm text-navy outline-none"
                      />
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void saveItem(item.id, { idea: false, maybe: false })}
                          className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-[#D8EAFC]"
                          aria-label={`Mark ${item.title} as Must`}
                        >
                          Must
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveItem(item.id, { idea: false, maybe: true })}
                          className="rounded-full bg-idea-bg px-2 py-0.5 text-[11px] font-semibold text-idea hover:bg-[#FBEBB5]"
                          aria-label={`Mark ${item.title} as Maybe`}
                        >
                          Maybe
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTask(item)}
                          aria-label={`Remove idea ${item.title}`}
                          className="grid size-7 place-items-center rounded-md text-muted hover:text-[var(--danger)]"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : openDecided.length > 0 ? (
                <p className="mt-3 text-xs text-muted">
                  All {openDecided.length} idea{openDecided.length === 1 ? " is" : "s are"} organized below. Drop more anytime.
                </p>
              ) : null}

              {/* Helm web idea suggestions */}
              {foundIdeas && (
                <div
                  aria-label="Ideas from Helm"
                  className="mt-4 rounded-2xl border border-[#D4E4F7] bg-[#EDF4FC] p-3.5"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-primary">
                      ✦ {foundIdeas.searched ? "What has worked for others" : "Ideas from Helm"}
                    </p>
                    <button
                      type="button"
                      onClick={() => setFoundIdeas(null)}
                      className="text-xs font-medium text-muted hover:text-navy"
                    >
                      Close
                    </button>
                  </div>
                  <ul className="divide-y divide-primary/10">
                    {foundIdeas.ideas.map((s) => (
                      <li key={s.title} className="flex flex-wrap items-start gap-2 py-2">
                        <div className="min-w-0 flex-1 basis-56 text-sm text-navy">
                          <span className="font-medium">{s.title}</span>
                          <span className="mt-0.5 block text-xs text-muted">
                            {s.why}
                            {s.source_url && (
                              <>
                                {" · "}
                                <a
                                  href={s.source_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 underline"
                                >
                                  {s.source_title || "source"}
                                  <ExternalLink className="size-3" aria-hidden="true" />
                                </a>
                              </>
                            )}
                          </span>
                        </div>
                        {addedSuggestions.has(s.title) ? (
                          <span className="rounded-full bg-[var(--success-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--success)]">
                            ✓ Added
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void takeSuggestion(s)}
                            aria-label={`Add idea: ${s.title}`}
                            className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-white px-3 text-xs font-semibold text-navy hover:border-primary"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                            Add
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Suggested batches section */}
            <section aria-labelledby="batches-heading" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="batches-heading" className="text-lg font-bold tracking-[-0.01em] text-navy">
                    Suggested batches
                  </h2>
                  <p className="text-xs text-muted">
                    Helm grouped similar ideas. Review what&apos;s essential before scheduling.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={grouping || openItems.length === 0}
                    onClick={() => void handleSuggestBatches()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-primary hover:border-primary hover:bg-primary-soft disabled:opacity-40"
                  >
                    {grouping ? (
                      <>
                        <HelmWheel /> Grouping…
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        {batches.length > 0 ? "Regroup with Helm" : "Suggest batches"}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingBatch((v) => !v)}
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-navy hover:border-primary"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    Add batch
                  </button>
                </div>
              </div>

              {groupNote && (
                <div className="rounded-2xl border border-[#D4E4F7] bg-[#EDF4FC] px-4 py-3 text-sm text-navy">
                  {groupNote}
                </div>
              )}

              {addingBatch && (
                <form
                  onSubmit={(e) => void handleCreateBatch(e)}
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white p-3"
                >
                  <input
                    autoFocus
                    value={newBatchName}
                    onChange={(e) => setNewBatchName(e.target.value)}
                    maxLength={80}
                    aria-label="New batch name"
                    placeholder="Batch name (e.g. Understand the code)"
                    className="min-h-9 min-w-0 flex-1 rounded-xl border border-line px-3 text-base text-navy outline-none focus:border-primary md:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={!newBatchName.trim()}
                    className="h-9 rounded-full bg-primary px-4 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    Create batch
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingBatch(false);
                      setNewBatchName("");
                    }}
                    className="h-9 rounded-full border border-line px-3 text-xs font-medium text-muted"
                  >
                    Cancel
                  </button>
                </form>
              )}

              {batches.length === 0 && ungrouped.length === 0 ? (
                <div className="rounded-[18px] border border-dashed border-line bg-white/70 p-6 text-center">
                  <p className="text-sm font-medium text-navy">No batches yet.</p>
                  <p className="mt-1 text-xs text-muted">
                    Add ideas above, then tap <span className="font-semibold text-primary">Suggest batches</span> or create your own.
                  </p>
                </div>
              ) : (
                <ol
                  aria-label="Batches"
                  className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
                >
                  {batches.map((batch, index) => (
                    <li
                      key={batch.name}
                      aria-label={`Batch ${index + 1}: ${batch.name}`}
                      className="flex flex-col justify-between rounded-[18px] border border-line bg-white p-4 shadow-[0_1px_3px_rgba(16,35,55,0.03)]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => void toggleBatchPriority(batch)}
                            title="Click to switch between Must and Maybe"
                            aria-label={`${batch.name}: ${batch.isMaybe ? "Maybe" : "Must"}. Switch priority`}
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition ${
                              batch.isMaybe
                                ? "bg-idea-bg text-idea hover:bg-[#FBEBB5]"
                                : "bg-primary-soft text-primary hover:bg-[#D8EAFC]"
                            }`}
                          >
                            {batch.isMaybe ? "Maybe" : "Must"}
                          </button>
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-muted">
                              {batch.items.length} {batch.items.length === 1 ? "idea" : "ideas"}
                            </span>
                            <button
                              type="button"
                              disabled={index === 0}
                              onClick={() => void moveBatch(index, -1)}
                              aria-label={`Move ${batch.name} earlier`}
                              className="grid size-6 place-items-center rounded text-muted hover:bg-bg hover:text-navy disabled:opacity-25"
                            >
                              <ChevronLeft className="size-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={index === batches.length - 1}
                              onClick={() => void moveBatch(index, 1)}
                              aria-label={`Move ${batch.name} later`}
                              className="grid size-6 place-items-center rounded text-muted hover:bg-bg hover:text-navy disabled:opacity-25"
                            >
                              <ChevronRight className="size-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteBatch(batch.name)}
                              aria-label={`Remove batch ${batch.name}`}
                              className="grid size-6 place-items-center rounded text-muted hover:text-[var(--danger)]"
                            >
                              <X className="size-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-2.5">
                          <EditText
                            value={batch.name}
                            label={`Batch name: ${batch.name}`}
                            onSave={(v) => void renameBatch(batch.name, v)}
                            className="w-full bg-transparent text-[15px] font-bold leading-snug text-navy outline-none focus:rounded focus:ring-1 focus:ring-primary"
                          />
                        </div>
                        {batch.why && <p className="mt-0.5 text-xs text-muted">{batch.why}</p>}

                        <ul className="mt-2.5 space-y-1.5">
                          {batch.items.map((item) => (
                            <li key={item.id} className="flex items-start gap-2 text-sm text-navy">
                              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/60" aria-hidden="true" />
                              <button
                                type="button"
                                onClick={() => setOpenItem(item)}
                                className="min-w-0 flex-1 text-left leading-snug hover:text-primary"
                              >
                                {item.title}
                                {item.maybe && !batch.isMaybe && (
                                  <span className="ml-1.5 rounded-full bg-idea-bg px-1.5 py-0.5 text-[10px] font-semibold text-idea">
                                    Maybe
                                  </span>
                                )}
                              </button>
                            </li>
                          ))}
                          {batch.items.length === 0 && (
                            <li className="text-xs text-muted">Empty batch — add an idea below.</li>
                          )}
                        </ul>
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void addItemToBatch(batch);
                        }}
                        className="mt-3 flex items-center gap-1.5 border-t border-dashed border-line pt-2.5"
                      >
                        <Plus className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                        <input
                          value={batchDrafts[batch.name] ?? ""}
                          onChange={(e) => setBatchDrafts((cur) => ({ ...cur, [batch.name]: e.target.value }))}
                          aria-label={`Add idea to ${batch.name}`}
                          placeholder={`Add to ${batch.name}…`}
                          className="min-h-8 min-w-0 flex-1 bg-transparent text-base text-navy outline-none placeholder:text-muted md:text-xs"
                        />
                        {(batchDrafts[batch.name] ?? "").trim() && (
                          <button
                            type="submit"
                            className="rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            Add
                          </button>
                        )}
                      </form>
                    </li>
                  ))}

                  {/* Ungrouped decided items, if any */}
                  {ungrouped.length > 0 && (
                    <li
                      aria-label="Ungrouped items"
                      className="flex flex-col rounded-[18px] border border-dashed border-line bg-bg/60 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-muted">
                          Ungrouped
                        </span>
                        <span className="text-xs text-muted">{ungrouped.length}</span>
                      </div>
                      <ul className="mt-2.5 space-y-2">
                        {ungrouped.map((item) => (
                          <li key={item.id} className="flex items-center gap-2 text-sm text-navy">
                            <button
                              type="button"
                              onClick={() => setOpenItem(item)}
                              className="min-w-0 flex-1 text-left leading-snug hover:text-primary"
                            >
                              {item.title}
                            </button>
                            {batches.length > 0 && (
                              <select
                                aria-label={`Move ${item.title} to batch`}
                                defaultValue=""
                                onChange={(e) => e.target.value && void saveItem(item.id, { chunk: e.target.value })}
                                className="max-w-28 rounded-lg border border-line bg-white px-1.5 py-1 text-[11px] text-muted outline-none"
                              >
                                <option value="" disabled>
                                  Batch…
                                </option>
                                {batches.map((b) => (
                                  <option key={b.name} value={b.name}>
                                    {b.name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </li>
                        ))}
                      </ul>
                    </li>
                  )}
                </ol>
              )}
            </section>
          </div>
        )}

        {/* ================= TAB 2: TIMELINE ================= */}
        {activeTab === "timeline" && (
          <div className="space-y-5">
            {/* Visual timeline Gantt card */}
            <section
              aria-labelledby="visual-timeline-heading"
              className="rounded-[20px] border border-line bg-white p-4 shadow-[0_1px_3px_rgba(16,35,55,0.03)] md:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="visual-timeline-heading" className="text-lg font-bold tracking-[-0.01em] text-navy">
                    Visual timeline
                  </h2>
                  <p className="text-xs text-muted">
                    {grid.columns.length <= 5 ? "Suggested work week" : "Project schedule"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {grid.headerSpan && (
                    <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-semibold text-primary">
                      <Calendar className="size-3.5" aria-hidden="true" />
                      {grid.headerSpan}
                    </span>
                  )}
                  {unscheduledMusts.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSuggestDates}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary hover:bg-[#D8EAFC]"
                    >
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      Suggest dates
                    </button>
                  )}
                </div>
              </div>

              {grid.bars.length === 0 && maybeBatches.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-line bg-bg/60 p-4 text-sm text-muted">
                  Group your ideas into batches or add tasks below to see them on the timeline.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <div className="min-w-[520px]">
                    {/* Column header */}
                    <div
                      className="grid items-center border-b border-line pb-2 text-[11px] font-bold uppercase tracking-[0.06em] text-muted"
                      style={{
                        gridTemplateColumns: `minmax(150px, 1.3fr) repeat(${grid.columns.length}, minmax(68px, 1fr))`,
                      }}
                    >
                      <span>Batch</span>
                      {grid.columns.map((col) => (
                        <span key={col.key} className="text-center">
                          {col.label}
                        </span>
                      ))}
                    </div>

                    {/* Batch bars */}
                    <div className="divide-y divide-line">
                      {grid.bars.map((bar, idx) => (
                        <div
                          key={bar.batch.name}
                          className="grid items-center py-2.5"
                          style={{
                            gridTemplateColumns: `minmax(150px, 1.3fr) repeat(${grid.columns.length}, minmax(68px, 1fr))`,
                          }}
                        >
                          <div className="pr-3">
                            <p className="truncate text-sm font-bold text-navy">{bar.batch.name}</p>
                            <p className="text-xs text-muted">
                              Must · {bar.rangeLabel}
                            </p>
                          </div>
                          <div
                            className="relative col-span-full grid items-center rounded-xl border border-line bg-bg/70 py-1.5"
                            style={{
                              gridColumn: `2 / span ${grid.columns.length}`,
                              gridTemplateColumns: `repeat(${grid.columns.length}, minmax(0, 1fr))`,
                            }}
                          >
                            <div
                              className={`mx-1 truncate rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                                idx === 0 ? "bg-primary text-white" : "bg-[#D8EAFC] text-navy"
                              }`}
                              style={{
                                gridColumn: `${bar.startCol + 1} / span ${bar.spanCols}`,
                              }}
                            >
                              {bar.batch.name}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Parked Maybe batches */}
                    {maybeBatches.length > 0 && (
                      <div className="mt-3 space-y-2 border-t border-line pt-3">
                        {maybeBatches.map((batch) => (
                          <div
                            key={batch.name}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bg px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="rounded-full bg-idea-bg px-2.5 py-0.5 text-xs font-semibold text-idea">
                                Maybe
                              </span>
                              <span className="truncate text-sm font-medium text-navy">
                                {batch.name} · {batch.items.length}{" "}
                                {batch.items.length === 1 ? "idea" : "ideas"} parked
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-muted">Unscheduled</span>
                              <button
                                type="button"
                                onClick={() => void toggleBatchPriority(batch)}
                                className="rounded-full border border-line bg-white px-2.5 py-1 text-xs font-semibold text-primary hover:border-primary"
                              >
                                Make Must
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Ready to add (unscheduled Musts) */}
            {unscheduledMusts.length > 0 && (
              <section
                aria-labelledby="ready-to-add-heading"
                className="rounded-[20px] border border-line bg-white p-4 shadow-[0_1px_3px_rgba(16,35,55,0.03)] md:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 id="ready-to-add-heading" className="text-lg font-bold tracking-[-0.01em] text-navy">
                      Ready to add
                    </h2>
                    <p className="text-xs text-muted">
                      {unscheduledMusts.length} proposed task{unscheduledMusts.length === 1 ? "" : "s"} ·{" "}
                      {decidedItems.some(isScheduled) ? "Unscheduled musts" : "Nothing is scheduled yet"}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={schedulingAll}
                    onClick={() => void scheduleAllMusts()}
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-primary hover:border-primary hover:bg-primary-soft disabled:opacity-40"
                  >
                    {schedulingAll ? "Adding…" : `Add all ${unscheduledMusts.length} tasks`}
                  </button>
                </div>

                <ul aria-label="Ready to add" className="mt-3 divide-y divide-line">
                  {unscheduledMusts.map((item) => {
                    const draftDate = proposedDates[item.id] ?? "";
                    return (
                      <li key={item.id} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:gap-3">
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => void completeItem(item.id)}
                            aria-label={`Mark ${item.title} complete`}
                            className="size-5 shrink-0 rounded-full border-2 border-[#B9C8D9] hover:border-primary"
                          />
                          <button
                            type="button"
                            onClick={() => setOpenItem(item)}
                            className="min-w-0 flex-1 text-left text-sm font-semibold text-navy hover:text-primary"
                          >
                            {item.title}
                          </button>
                        </div>
                        <div className="flex shrink-0 items-center justify-between gap-2 pl-7 sm:justify-end sm:pl-0">
                          <label className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-bg px-2.5 text-xs text-navy">
                            <input
                              type="date"
                              aria-label={`Date for ${item.title}`}
                              value={draftDate}
                              onChange={(e) =>
                                setProposedDates((cur) => ({ ...cur, [item.id]: e.target.value }))
                              }
                              className="bg-transparent text-xs font-medium text-navy outline-none"
                            />
                            {draftDate && (
                              <span className="hidden text-muted sm:inline">({monthDay(draftDate)})</span>
                            )}
                          </label>
                          <button
                            type="button"
                            onClick={() => void scheduleSingleTask(item)}
                            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary hover:bg-[#D8EAFC]"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                            Add task
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Full project tasks & batch editor */}
            <section
              aria-labelledby="project-tasks-heading"
              className="rounded-[20px] border border-line bg-white p-4 shadow-[0_1px_3px_rgba(16,35,55,0.03)] md:p-5"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 id="project-tasks-heading" className="text-lg font-bold tracking-[-0.01em] text-navy">
                  Project tasks
                </h2>
                <span className="text-xs text-muted">
                  {decidedItems.filter((i) => !i.maybe && isOpen(i)).length} open musts
                </span>
              </div>
              <ProjectActionGroups project={project} items={decidedItems} milestones={milestones} />
              <div className="mt-3">
                <AddProjectAction project={project} />
              </div>
            </section>
          </div>
        )}

        {/* Delete project footer */}
        <div className="border-t border-line pt-4 text-xs">
          {!deleting ? (
            <button
              type="button"
              onClick={() => setDeleting(true)}
              className="inline-flex items-center gap-1.5 text-muted hover:text-[var(--danger)]"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              Delete project…
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void removeProject()}
                className="rounded-full bg-[var(--danger)] px-3.5 py-1.5 font-semibold text-white"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setDeleting(false)}
                className="rounded-full border border-line bg-white px-3.5 py-1.5 font-medium text-navy"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Docked Ask Helm rail on Mac (xl+) */}
      <aside
        data-ask-docked
        aria-label="Ask Helm"
        className="hidden min-w-0 flex-col border-l border-line bg-white xl:sticky xl:top-0 xl:flex xl:h-dvh"
      >
        <div className="flex h-14 shrink-0 items-center border-b border-line px-4">
          <AskTitle subtitle={title || project.title} />
        </div>
        <AskChat />
      </aside>

      <ItemSheet item={openItem} areas={areas} onClose={() => setOpenItem(null)} />
      {sharing && <CoachShareDialog project={project} onClose={() => setSharing(false)} />}
    </div>
  );
}
