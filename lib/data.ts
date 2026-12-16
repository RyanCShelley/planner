"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "./supabase/client";
import { addDays, toISO, weekStart } from "./dates";
import { usePendingDeletes } from "./pending-deletes";
import type { Area, AreaFocus, CalendarHide, AreaRole, Block, Capture, CaptureToken, Completion, FocusNote, Goal, GoalActivity, Milestone, Review, WeekFreeze, Item, LifePlanDoc, LifeValue, DeckCard, DayCheckin, Note, Notebook, StartStep, AboutSection, HelmContext, Project, ScheduleRule, UserSettings, TeamworkConnection, PlannedTeamwork, TaskBatch } from "./types";

export const db = () => createClient();

// After any write, every list on screen reloads, even if a realtime update is late or missing.
const CHANGED = "planner:changed";
export const changed = () => window.dispatchEvent(new Event(CHANGED));

// Errors are shown instead of failing silently.
export const ERROR = "planner:error";
export const showError = (message: string) => window.dispatchEvent(new CustomEvent(ERROR, { detail: message }));

/** Run a Supabase write; show its error if it fails, then refresh lists. Returns false on error. */
export async function mutate(q: PromiseLike<{ error: { message: string } | null }>): Promise<boolean> {
  const { error } = await q;
  if (error) showError(error.message);
  changed();
  return !error;
}

// Loads a table and reloads it whenever it changes on any device (Supabase realtime).
function useTable<T>(table: string, load: () => PromiseLike<{ data: T[] | null }>, deps: unknown[] = []) {
  const [rows, setRows] = useState<T[] | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    const res = (await load()) as { data: T[] | null; error?: { message: string } | null };
    if (res.error) showError(res.error.message);
    setRows(res.data ?? []);
  }, deps);

  useEffect(() => {
    reload();
    const ch = db()
      .channel(`${table}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table }, () => reload())
      .subscribe();
    window.addEventListener(CHANGED, reload);
    return () => {
      window.removeEventListener(CHANGED, reload);
      db().removeChannel(ch);
    };
  }, [reload, table]);

  return { rows, reload };
}

/** For other modules' tables (disciplines). */
export const useTableRows = useTable;

export function useAreas() {
  const { rows, reload } = useTable<Area>("areas", () => db().from("areas").select("*").order("sort"));
  return { areas: rows ?? [], loading: rows === null, reload };
}

export function useAreaRoles() {
  const { rows, reload } = useTable<AreaRole>("area_roles", () => db().from("area_roles").select("*").order("sort").order("created_at"));
  return { roles: rows ?? [], loading: rows === null, reload };
}

export type ItemFilter = { inbox?: boolean; areaId?: string; goalId?: string; open?: boolean };

export function useBlocks(from: string, to: string) {
  const { rows, reload } = useTable<Block>(
    "blocks",
    () => db().from("blocks").select("*").gte("date", from).lte("date", to).order("start_time", { nullsFirst: false }).order("created_at"),
    [from, to],
  );
  return { blocks: rows ?? [], loading: rows === null, reload };
}

/** Google events hidden in Helm, and the events Helm slots took over (both hide the Google event in Helm only). */
export function useCalendarHides() {
  const { rows } = useTable<CalendarHide>("calendar_hides", () => db().from("calendar_hides").select("id, scope, key, label"));
  const { rows: taken } = useTable<{ source_event_id: string }>(
    "blocks",
    () => db().from("blocks").select("source_event_id").not("source_event_id", "is", null),
  );
  const takenOver = useMemo(() => new Set((taken ?? []).map((b) => b.source_event_id)), [taken]);
  return { hides: rows ?? [], takenOver };
}

export function useItems(f: ItemFilter = {}) {
  const { rows, reload } = useTable<Item>(
    "items",
    () => {
      let q = db().from("items").select("*").order("created_at", { ascending: true });
      if (f.open !== false) q = q.is("done_at", null);
      if (f.inbox) q = q.is("due_date", null).is("block_id", null).eq("someday", false).is("project_id", null);
      if (f.areaId) q = q.eq("area_id", f.areaId);
      if (f.goalId) q = q.eq("goal_id", f.goalId);
      return q;
    },
    [f.inbox, f.areaId, f.goalId, f.open],
  );
  const hidden = usePendingDeletes();
  const items = useMemo(() => (rows ?? []).filter((item) => !hidden.has(item.id)), [rows, hidden]);
  return { items, loading: rows === null, reload };
}

/** Today's top 3 for a day: the picked tasks, done or not, in their order. */
export function useDayPicks(day: string) {
  const { rows } = useTable<Item>("items", () => db().from("items").select("*").eq("picked_for", day).order("pick_rank"), [day]);
  const hidden = usePendingDeletes();
  return useMemo(() => (rows ?? []).filter((item) => !hidden.has(item.id)), [rows, hidden]);
}

export const MAX_PICKS = 3;

/** Picks a task as one of the day's three, in the first free place; it moves to that day if it was elsewhere. */
export async function pickForDay(item: Item, day: string, picks: Item[]) {
  const taken = new Set(picks.filter((p) => p.id !== item.id).map((p) => p.pick_rank));
  const rank = [1, 2, 3].find((n) => !taken.has(n));
  if (!rank) return showError(`Today's top 3 already has ${MAX_PICKS}. Remove one first.`), false;
  const move = item.due_date === day ? {} : { due_date: day, block_id: null };
  return mutate(db().from("items").update({ picked_for: day, pick_rank: rank, ...move }).eq("id", item.id));
}

export const unpick = (item: Item) => mutate(db().from("items").update({ picked_for: null, pick_rank: null }).eq("id", item.id));

export function useUserSettings() {
  const { rows } = useTable<UserSettings>("user_settings", () => db().from("user_settings").select("*"));
  return rows?.[0] ?? null;
}

export async function saveUserSettings(patch: Partial<Omit<UserSettings, "user_id">>) {
  return mutate(db().from("user_settings").upsert(patch, { onConflict: "user_id" }));
}

/** Completed tasks: today's (true), one day's ("YYYY-MM-DD"), or the latest 50 (false). */
export function useCompletedItems(todayOnly: boolean | string) {
  const day = typeof todayOnly === "string" ? todayOnly : todayOnly ? toISO(new Date()) : null;
  const range = day ? (() => {
    const [y, m, d] = day.split("-").map(Number);
    return [new Date(y, m - 1, d).toISOString(), new Date(y, m - 1, d + 1).toISOString()] as const;
  })() : null;
  const { rows } = useTable<Item>(
    "items",
    () => {
      const query = db().from("items").select("*").not("done_at", "is", null).order("done_at", { ascending: false });
      return range ? query.gte("done_at", range[0]).lt("done_at", range[1]) : query.limit(50);
    },
    [range?.[0]],
  );
  return { items: rows ?? [], loading: rows === null };
}

// Completing goes through the Python API so repeating items get their next instance.
export const ITEM_COMPLETED = "planner:item-completed";

export async function undoItemCompletion(id: string) {
  const { data, error } = await db().rpc("undo_item_completion", { item_id: id });
  return mutate(Promise.resolve({ error: error ?? (data ? null : { message: "Task is already open or was deleted." }) }));
}

export async function convertItemToNote(id: string, title: string, body: string | null, areaId: string | null) {
  const { data, error } = await db().rpc("convert_item_to_note", {
    item_id: id, note_title: title, note_body: body, note_area: areaId,
  });
  return mutate(Promise.resolve({ error: error ?? (data ? null : { message: "Task is already complete or was deleted." }) }));
}

export async function completeItem(id: string) {
  const { data } = await db().auth.getSession();
  const res = await fetch(`/api/items/${id}/complete`, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` },
  }).catch((error) => {
    showError("Couldn't reach Helm. Try again.");
    throw error;
  });
  changed();
  if (!res.ok) {
    showError(`Couldn't mark it done (${res.status}).`);
    throw new Error(await res.text());
  }
  window.dispatchEvent(new CustomEvent(ITEM_COMPLETED, { detail: id }));
  return (await res.json()) as { next_due: string | null };
}

export type GoalProgress = { goal: string; done: number; total: number };

/**
 * After a completion: how this week is going for the goal the task serves (null when it has none).
 * The week runs Monday to Sunday. Done counts the goal's completions this week from the completions log, so
 * deleted tasks still count; the total adds the ones still open and due this week, so finishing never shrinks it.
 */
export async function goalWeekProgress(itemId: string): Promise<GoalProgress | null> {
  const { data: item } = await db().from("items").select("goal_id").eq("id", itemId).maybeSingle();
  if (!item?.goal_id) return null;
  const monday = weekStart();
  const [y, m, d] = monday.split("-").map(Number);
  const since = new Date(y, m - 1, d).toISOString();
  const [goal, done, open] = await Promise.all([
    db().from("goals").select("goal").eq("id", item.goal_id).maybeSingle(),
    db().from("item_completions").select("id", { count: "exact", head: true }).eq("goal_id", item.goal_id).gte("completed_at", since),
    db().from("items").select("id", { count: "exact", head: true }).eq("goal_id", item.goal_id).is("done_at", null)
      .gte("due_date", monday).lte("due_date", addDays(monday, 6)),
  ]);
  if (!goal.data || done.error || open.error) return null;
  const finished = done.count ?? 0;
  return { goal: goal.data.goal, done: finished, total: finished + (open.count ?? 0) };
}

export function useProjects() {
  const { rows, reload } = useTable<Project>("projects", () => db().from("projects").select("*").order("created_at"));
  return { projects: rows ?? [], loading: rows === null, reload };
}

/** Milestones for one goal, or for every goal when none is given (the review). */
export function useMilestones(goalId?: string) {
  const { rows, reload } = useTable<Milestone>("milestones", () => {
    const q = db().from("milestones").select("*").order("sort").order("created_at");
    return goalId ? q.eq("goal_id", goalId) : q;
  }, [goalId ?? "all"]);
  return { milestones: rows ?? [], loading: rows === null, reload };
}

export function useWeekFreezes(goalId: string) {
  const { rows } = useTable<WeekFreeze>("week_freezes", () => db().from("week_freezes").select("*").eq("goal_id", goalId), [goalId]);
  return rows ?? [];
}

/** A goal's completions since a local date (YYYY-MM-DD), from the completions log. */
export function useCompletions(goalId: string, since: string) {
  const { rows } = useTable<Completion>("item_completions", () => {
    const [y, m, d] = since.split("-").map(Number);
    return db().from("item_completions").select("*").eq("goal_id", goalId).gte("completed_at", new Date(y, m - 1, d).toISOString());
  }, [goalId, since]);
  return rows ?? [];
}

/** Every completion from a day on (local midnight), for the review's scorecard. */
export function useCompletionsSince(since: string) {
  const { rows } = useTable<Completion>("item_completions", () => {
    const [y, m, d] = since.split("-").map(Number);
    return db().from("item_completions").select("*").gte("completed_at", new Date(y, m - 1, d).toISOString());
  }, [since]);
  return rows;
}

/** When each goal last had a completed action (goals with none are absent). */
export function useGoalActivity() {
  const { rows } = useTable<GoalActivity>("item_completions", () => db().from("goal_last_activity").select("*"));
  return rows;
}

/** The saved review for a week, if any. */
export function useReview(weekStart: string) {
  const { rows } = useTable<Review>("reviews", () => db().from("reviews").select("*").eq("week_start", weekStart), [weekStart]);
  return rows?.[0] ?? null;
}

export async function saveReviewSummary(weekStart: string, summary: string) {
  return mutate(db().from("reviews").upsert({ week_start: weekStart, summary }, { onConflict: "user_id,week_start" }));
}

/** Where a goal lives: its project's page for a project goal, else its own page. */
export const goalHref = (goal: { id: string; project_id: string | null }) => (goal.project_id ? `/projects/${goal.project_id}` : `/goals/${goal.id}`);

export function useGoals() {
  const { rows, reload } = useTable<Goal>("goals", () => db().from("goals").select("*").order("created_at"));
  return { goals: rows ?? [], loading: rows === null, reload };
}

/** Captures waiting to be chunked, for one project. */
export function useCaptures(projectId: string) {
  const { rows } = useTable<Capture>(
    "captures",
    () => db().from("captures").select("*").eq("project_id", projectId).order("created_at"),
    [projectId],
  );
  return { captures: rows ?? [] };
}

export function useRules(projectId: string) {
  const { rows } = useTable<ScheduleRule>(
    "schedule_rules",
    () => db().from("schedule_rules").select("*").eq("project_id", projectId).order("created_at"),
    [projectId],
  );
  return { rules: rows ?? [] };
}

/** Puts blocks for project schedules on the board for the next two weeks. Safe to call often. */
export async function fillScheduleBlocks(today: string) {
  const { data, error } = await db().rpc("fill_rule_blocks", { p_today: today, p_days: 14 });
  if (error) showError(error.message);
  else if (data) changed();
}

/** An area's focuses, newest first. The first one with no end date is the current focus. */
export function useFocuses(areaId: string) {
  const { rows } = useTable<AreaFocus>(
    "area_focuses",
    () => db().from("area_focuses").select("*").eq("area_id", areaId).order("started_on", { ascending: false }).order("created_at", { ascending: false }),
    [areaId],
  );
  return { focuses: rows ?? [], loading: rows === null };
}

export function useFocusNotes(focusIds: string[]) {
  const key = focusIds.join(",");
  const { rows } = useTable<FocusNote>(
    "focus_notes",
    () => db().from("focus_notes").select("*").in("focus_id", focusIds.length ? focusIds : ["00000000-0000-0000-0000-000000000000"]).order("created_at"),
    [key],
  );
  return { notes: rows ?? [] };
}

/** The current focus of every area (one per area at most). */
export function useCurrentFocuses() {
  const { rows } = useTable<AreaFocus>("area_focuses", () => db().from("area_focuses").select("*").is("ended_on", null));
  return { focuses: rows ?? [] };
}

/** Actions finished on or after a date, newest first. */
export function useDoneSince(from: string) {
  const { rows } = useTable<Item>(
    "items",
    () => db().from("items").select("*").gte("done_at", from).order("done_at", { ascending: false }),
    [from],
  );
  return { done: rows ?? [] };
}

export function useNotes() {
  const { rows, reload } = useTable<Note>(
    "notes",
    () => db().from("notes").select("*").order("updated_at", { ascending: false }),
  );
  return { notes: rows ?? [], loading: rows === null, reload };
}

// --- Notebooks (0047) -----------------------------------------------------------------------------------------

export function useNotebooks() {
  const { rows } = useTable<Notebook>("notebooks", () => db().from("notebooks").select("*").order("sort").order("created_at"));
  return { notebooks: rows ?? [], loading: rows === null };
}

/** The built-in notebooks are made once, the first time Notebooks opens. */
export const seedNotebooks = () => db().rpc("seed_notebooks_for_me").then(() => changed());

export const saveNotebook = (id: string, patch: Partial<Pick<Notebook, "name" | "icon" | "prompts" | "ai_read" | "find_commitments">>) =>
  mutate(db().from("notebooks").update(patch).eq("id", id));

export async function addNotebook(name: string, sort: number) {
  const { data } = await db().from("notebooks").insert({ name: name.slice(0, 60), sort }).select("*").single();
  changed();
  return data as Notebook | null;
}

export const deleteNotebook = (id: string) => mutate(db().from("notebooks").delete().eq("id", id));

/** Today's page in a notebook: the one already written today, or a new one with the notebook's prompts. */
export async function openTodaysEntry(book: Notebook, today: string, label: string): Promise<string | null> {
  const found = await db().from("notes").select("id").eq("notebook_id", book.id).eq("entry_date", today).limit(1);
  if (found.data?.[0]) return found.data[0].id as string;
  const { data } = await db().from("notes")
    .insert({ notebook_id: book.id, entry_date: today, title: `${book.name} · ${label}`, body: "", fields: book.prompts.map((q) => ({ q, a: "" })) })
    .select("id").single();
  changed();
  return (data?.id as string) ?? null;
}

// --- About me (0047): Helm-drafted sections he approves ---------------------------------------------------------

export const ABOUT: { key: AboutSection; title: string; from: string }[] = [
  { key: "who", title: "Who I am", from: "Life Plan, roles and areas" },
  { key: "matters", title: "What matters", from: "Values, Mission & Resolutions" },
  { key: "work", title: "How I work", from: "Settings, End the day, your instructions" },
  { key: "lately", title: "Lately", from: "Notebooks Helm reads, last 4 weeks" },
];

export function useAbout() {
  const { rows } = useTable<HelmContext>("helm_context", () => db().from("helm_context").select("*").eq("kind", "about"));
  const all = rows ?? [];
  return { sections: new Map(all.map((r) => [r.section as AboutSection, r])), loading: rows === null };
}

/** Keep Helm's draft beside the approved text; nothing Helm writes is sent to the AI until he approves it. */
export const saveAboutDraft = (existing: HelmContext | undefined, section: AboutSection, draft: string) =>
  existing
    ? mutate(db().from("helm_context").update({ draft, drafted_at: now() }).eq("id", existing.id))
    : mutate(db().from("helm_context").insert({ kind: "about", section, title: section, body: "", draft, drafted_at: now() }));

export const approveAbout = (existing: HelmContext | undefined, section: AboutSection, body: string) =>
  existing
    ? mutate(db().from("helm_context").update({ body, draft: null, approved_at: now(), updated_at: now() }).eq("id", existing.id))
    : mutate(db().from("helm_context").insert({ kind: "about", section, title: section, body, approved_at: now() }));

export const dismissAboutDraft = (existing: HelmContext) => mutate(db().from("helm_context").update({ draft: null }).eq("id", existing.id));

export const setAboutEnabled = (existing: HelmContext, enabled: boolean) =>
  mutate(db().from("helm_context").update({ enabled }).eq("id", existing.id));

export function useLifePlanDocs() {
  const { rows, reload } = useTable<LifePlanDoc>(
    "life_plan_docs",
    () => db().from("life_plan_docs").select("*").order("updated_at", { ascending: false }),
  );
  return { docs: rows ?? [], loading: rows === null, reload };
}

export const OPEN_CAPTURE = "helm:open-capture";
export const openCapture = (mode?: "text" | "voice" | "photo") =>
  window.dispatchEvent(new CustomEvent(OPEN_CAPTURE, { detail: mode ?? "text" }));

export const OPEN_ASK_HELM = "helm:open-ask";
export const openAskHelm = (prompt?: string) =>
  window.dispatchEvent(new CustomEvent(OPEN_ASK_HELM, { detail: prompt ?? "" }));

// --- Instructions and context docs (Settings) -------------------------------------

export const INSTRUCTIONS_MAX = 8000; // GUIDANCE_INSTRUCTIONS_MAX in api/index.py
export const DOC_MAX = 20000; // per doc, as the database allows
export const DOCS_BUDGET = 16000; // GUIDANCE_DOCS_MAX: all enabled docs together

export function useCaptureTokens() {
  const { rows } = useTable<CaptureToken>("capture_tokens", () =>
    db().from("capture_tokens").select("id,label,created_at,last_used_at,revoked_at").order("created_at", { ascending: false }));
  return { tokens: rows ?? [], loading: rows === null };
}

export const revokeCaptureToken = (id: string) =>
  mutate(db().from("capture_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", id));

export function useTeamworkConnection() {
  const { rows } = useTable<TeamworkConnection>("work_brief_settings", () =>
    db().from("work_brief_settings").select("user_id,site,teamwork_user_id,teamwork_name,enabled,created_at,updated_at"));
  return { settings: rows?.[0] ?? null, loading: rows === null };
}

export const disconnectTeamwork = (userId: string) =>
  mutate(db().from("work_brief_settings").delete().eq("user_id", userId));


export function useHelmContext() {
  const { rows } = useTable<HelmContext>("helm_context", () => db().from("helm_context").select("*").order("created_at"));
  const all = (rows ?? []).filter((r) => r.kind !== "about");
  return { instructions: all.find((r) => r.kind === "instructions") ?? null, docs: all.filter((r) => r.kind === "doc"), loading: rows === null };
}

const now = () => new Date().toISOString();

export const saveInstructions = (existing: HelmContext | null, body: string) =>
  existing
    ? mutate(db().from("helm_context").update({ body, updated_at: now() }).eq("id", existing.id))
    : mutate(db().from("helm_context").insert({ kind: "instructions", body }));

export const addContextDoc = (title: string, body: string) =>
  mutate(db().from("helm_context").insert({ kind: "doc", title: title.slice(0, 120), body: body.slice(0, DOC_MAX) }));

export const updateContextDoc = (id: string, patch: Partial<Pick<HelmContext, "title" | "body" | "enabled">>) =>
  mutate(db().from("helm_context").update({ ...patch, updated_at: now() }).eq("id", id));

export const deleteContextDoc = (id: string) => mutate(db().from("helm_context").delete().eq("id", id));

// --- Life Plan deck, Start the day, End the day (0045) -------------------------------------------------------

export function useLifeValues() {
  const { rows } = useTable<LifeValue>("life_values", () => db().from("life_values").select("*").order("sort"));
  return { values: rows ?? [], loading: rows === null };
}

/** His six values are seeded once, the first time anything asks for them. */
export const seedValues = () => db().rpc("seed_values").then(() => changed());

export function useDeckCards() {
  const { rows } = useTable<DeckCard>("deck_cards", () => db().from("deck_cards").select("*").order("kind").order("sort"));
  return { cards: rows ?? [], loading: rows === null };
}

/** Check-ins from a day on (the deck streak and the Weekly Review read these). */
export function useCheckins(from: string) {
  const { rows } = useTable<DayCheckin>("day_checkins", () => db().from("day_checkins").select("*").gte("day", from).order("day"), [from]);
  return { checkins: rows ?? [], loading: rows === null };
}

/** Write part of a day's check-in, making the row if it isn't there yet. */
export const saveCheckin = (day: string, patch: Partial<Omit<DayCheckin, "id" | "day">>) =>
  mutate(db().from("day_checkins").upsert({ day, ...patch }, { onConflict: "user_id,day" }));

/** Tick one Start the day step for a day, keeping the others. */
export async function tickStartStep(step: StartStep, day = toISO(new Date())) {
  const { data } = await db().from("day_checkins").select("start_done").eq("day", day).maybeSingle();
  const done: string[] = data?.start_done ?? [];
  if (done.includes(step)) return;
  await saveCheckin(day, { start_done: [...done, step] as StartStep[] });
}

export function usePlannedTeamwork() {
  const { rows } = useTable<PlannedTeamwork>("planned_teamwork", () => db().from("planned_teamwork").select("*"));
  return rows ?? [];
}

// --- Task batches (Tasks page, 0050) ---------------------------------------------------------------------

/** His batches in order; the four defaults are made the first time none are found. */
export function useBatches() {
  const { rows, reload } = useTable<TaskBatch>("task_batches", () => db().from("task_batches").select("*").order("sort_order").order("created_at"));
  const [seeded, setSeeded] = useState(false);
  useEffect(() => {
    if (rows && rows.length === 0 && !seeded) {
      setSeeded(true);
      void db().rpc("seed_task_batches").then(() => changed());
    }
  }, [rows, seeded]);
  return { batches: rows ?? [], loading: rows === null, reload };
}

/** Add a batch (no id) or change one. */
export async function saveBatch(batch: Partial<Omit<TaskBatch, "created_at" | "is_default">> & { id?: string }) {
  const { id, ...patch } = batch;
  return id
    ? mutate(db().from("task_batches").update(patch).eq("id", id))
    : mutate(db().from("task_batches").insert(patch));
}

/** Remove a batch; its tasks become unbatched (the database sets batch_id to null). */
export const deleteBatch = (id: string) => mutate(db().from("task_batches").delete().eq("id", id));

/** Put tasks into a batch (or none). */
export const setBatch = (ids: string[], batchId: string | null) =>
  mutate(db().from("items").update({ batch_id: batchId }).in("id", ids));
