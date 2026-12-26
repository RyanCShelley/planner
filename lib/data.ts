"use client";

import { useCallback, useEffect, useId, useMemo, useSyncExternalStore } from "react";
import { api } from "./app-shell";
import { createClient } from "./supabase/client";
import { addDays, toISO, weekStart } from "./dates";
import { localTableCache, setCacheUserScope } from "./local-cache";
import { isBrowserOffline, offlineQueue, type OfflineMutation, type OfflineSyncSnapshot } from "./offline-queue";
import { usePendingDeletes } from "./pending-deletes";
import { TableStoreRegistry, type TableLoadResult } from "./table-store";
import { paletteColor } from "./palette";
import type { Area, AreaFocus, AreaRole, Block, CaptureToken, Completion, FocusNote, Goal, GoalActivity, Milestone, Review, Item, LifePlanDoc, LifeValue, DeckCard, DayCheckin, DayOff, Note, Notebook, StartStep, AboutSection, HelmContext, Project, UserSettings, TeamworkConnection, TeamworkMove, TaskBatch } from "./types";

export const db = () => createClient();

// After a write, affected lists reload immediately without waiting for realtime.
export const CHANGED = "planner:changed";
export const changed = (tables?: string | string[]) => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: tables ? { tables } : undefined }));
};

// Errors are shown instead of failing silently.
export const ERROR = "planner:error";
export const showError = (message: string) => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(ERROR, { detail: message }));
};

/** Run a Supabase write; show its error if it fails, then refresh affected lists. Returns false on error. */
export async function mutate(q: PromiseLike<{ error: { message: string } | null }>, tables?: string | string[]): Promise<boolean> {
  const { error } = await q;
  if (error) showError(error.message);
  changed(tables);
  return !error;
}

let registry: TableStoreRegistry | null = null;
let wired = false;

async function runOfflineMutation(mutation: OfflineMutation): Promise<{ ok: boolean; retryable?: boolean; error?: string }> {
  if (isBrowserOffline()) return { ok: false, retryable: true, error: "Still offline." };

  if (mutation.kind === "create_item") {
    const { error } = await db().from("items").insert(mutation.row).select("id").single();
    if (error) {
      const retryable = /fetch|network|timeout|502|503|504/i.test(error.message);
      return { ok: false, retryable, error: error.message };
    }
    return { ok: true };
  }

  if (mutation.kind === "complete_item") {
    const { data } = await db().auth.getSession();
    try {
      const res = await fetch(api(`/api/items/${mutation.itemId}/complete`), {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      });
      if (res.ok || res.status === 404) return { ok: true };
      return { ok: false, retryable: res.status >= 500, error: `Sync failed (${res.status})` };
    } catch {
      return { ok: false, retryable: true, error: "Couldn't reach Helm yet." };
    }
  }

  if (mutation.kind === "update_note") {
    const { error } = await db().from("notes").update(mutation.patch).eq("id", mutation.noteId);
    if (error) {
      const retryable = /fetch|network|timeout|502|503|504/i.test(error.message);
      return { ok: false, retryable, error: error.message };
    }
    return { ok: true };
  }

  return { ok: true };
}

/** Flush queued offline mutations now and refresh affected tables once confirmed. */
export async function syncOfflineNow() {
  if (isBrowserOffline()) return;
  const res = await offlineQueue.flush(runOfflineMutation);
  if (res.tables.length > 0) changed(res.tables);
}

const SERVER_OFFLINE: OfflineSyncSnapshot = {
  online: true,
  pendingCount: 0,
  syncing: false,
  lastSyncedCount: 0,
  lastSyncedAt: null,
  lastError: null,
};

export function useOfflineSync(): OfflineSyncSnapshot {
  // Ensure global online/offline listeners are attached when any component subscribes.
  if (typeof window !== "undefined") getRegistry();
  return useSyncExternalStore(offlineQueue.subscribe, offlineQueue.snapshot, () => SERVER_OFFLINE);
}

/** Optimistically patch all active stores for a table (e.g. when writing offline). */
export function patchTableRows<T>(table: string, updater: (rows: T[]) => T[]) {
  getRegistry().patchTable<T>(table, updater);
}

function getRegistry(): TableStoreRegistry {
  if (!registry) {
    registry = new TableStoreRegistry({
      subscribeRealtime(table, onEvent) {
        const ch = db()
          .channel(`table-${table}`)
          .on("postgres_changes", { event: "*", schema: "public", table }, () => onEvent())
          .subscribe();
        return () => {
          void db().removeChannel(ch);
        };
      },
      onError: showError,
      storage: localTableCache,
      isOffline: isBrowserOffline,
    });
  }
  if (!wired && typeof window !== "undefined") {
    wired = true;
    offlineQueue.setOnline(navigator.onLine !== false);
    window.addEventListener(CHANGED, (event) => {
      const tables = (event as CustomEvent<{ tables?: string | string[] } | undefined>).detail?.tables;
      registry?.invalidate(tables);
    });
    window.addEventListener("online", () => {
      offlineQueue.setOnline(true);
      void syncOfflineNow().then(() => registry?.invalidate());
    });
    window.addEventListener("offline", () => {
      offlineQueue.setOnline(false);
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) {
        void syncOfflineNow();
      }
    });
    void db()
      .auth.getSession()
      .then(({ data }) => {
        setCacheUserScope(data.session?.user?.id ?? null);
        if (navigator.onLine !== false && offlineQueue.snapshot().pendingCount > 0) {
          void syncOfflineNow();
        }
      });
    db().auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        setCacheUserScope(null);
        offlineQueue.clear();
        registry?.reset();
      } else if (session?.user?.id) {
        setCacheUserScope(session.user.id);
      }
    });
  }
  return registry;
}

/** Share the single realtime channel and invalidation stream for a table. */
export function subscribeTable(table: string, onChange: () => void) {
  return getRegistry().subscribeTable(table, onChange);
}

const serverNull = () => null;

// Loads a table via the shared registry so duplicate hooks share one query and one realtime channel.
function useTable<T>(table: string, load: () => PromiseLike<{ data: T[] | null; error?: { message: string } | null }>, deps: unknown[] = [], cacheKey?: string) {
  const instanceId = useId();
  const key = cacheKey ?? `${table}:local:${instanceId}:${JSON.stringify(deps)}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const store = useMemo(() => getRegistry().acquire<T>(table, key, load as () => PromiseLike<TableLoadResult<T>>), [table, key]);
  const rows = useSyncExternalStore(store.subscribe, store.snapshot, serverNull);
  const reload = useCallback(() => store.reload(), [store]);
  return { rows, reload };
}

/** For other modules' tables (disciplines, subtasks). */
export const useTableRows = useTable;

export function useAreas() {
  const { rows, reload } = useTable<Area>("areas", () => db().from("areas").select("*").order("sort"), [], "areas:all");
  return { areas: rows ?? [], loading: rows === null, reload };
}

export function useAreaRoles() {
  const { rows, reload } = useTable<AreaRole>("area_roles", () => db().from("area_roles").select("*").order("sort").order("created_at"), [], "area_roles:all");
  return { roles: rows ?? [], loading: rows === null, reload };
}

/**
 * `ideas`: include project ideas not yet called Must or Maybe (only the project page wants them).
 * A subtask is listed only when it has its own date; otherwise it follows its main task (see lib/subtasks).
 */
export type ItemFilter = { inbox?: boolean; areaId?: string; goalId?: string; open?: boolean; ideas?: boolean };

export function useBlocks(from: string, to: string) {
  const { rows, reload } = useTable<Block>(
    "blocks",
    () => db().from("blocks").select("*").gte("date", from).lte("date", to).order("start_time", { nullsFirst: false }).order("created_at"),
    [from, to],
    `blocks:${from}:${to}`,
  );
  return { blocks: rows ?? [], loading: rows === null, reload };
}

export function useItems(f: ItemFilter = {}) {
  const key = `items:${f.inbox ? 1 : 0}:${f.areaId ?? ""}:${f.goalId ?? ""}:${f.open !== false ? 1 : 0}:${f.ideas ? 1 : 0}`;
  const { rows, reload } = useTable<Item>(
    "items",
    () => {
      let q = db().from("items").select("*").order("created_at", { ascending: true }).or("parent_id.is.null,due_date.not.is.null");
      if (f.open !== false) q = q.is("done_at", null);
      if (!f.ideas) q = q.eq("idea", false);
      if (f.inbox) q = q.is("due_date", null).is("block_id", null).eq("someday", false).is("project_id", null);
      if (f.areaId) q = q.eq("area_id", f.areaId);
      if (f.goalId) q = q.eq("goal_id", f.goalId);
      return q;
    },
    [f.inbox, f.areaId, f.goalId, f.open, f.ideas],
    key,
  );
  const hidden = usePendingDeletes();
  const items = useMemo(() => (rows ?? []).filter((item) => !hidden.has(item.id)), [rows, hidden]);
  return { items, loading: rows === null, reload };
}

/** Today's top 3 for a day: the picked tasks, done or not, in their order. */
export function useDayPicks(day: string) {
  const { rows } = useTable<Item>("items", () => db().from("items").select("*").eq("picked_for", day).order("pick_rank"), [day], `items:picks:${day}`);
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
  return mutate(db().from("items").update({ picked_for: day, pick_rank: rank, ...move }).eq("id", item.id), "items");
}

export const unpick = (item: Item) => mutate(db().from("items").update({ picked_for: null, pick_rank: null }).eq("id", item.id), "items");

export function useUserSettings() {
  const { rows } = useTable<UserSettings>("user_settings", () => db().from("user_settings").select("*"), [], "user_settings:all");
  return rows?.[0] ?? null;
}

export async function saveUserSettings(patch: Partial<Omit<UserSettings, "user_id">>) {
  return mutate(db().from("user_settings").upsert(patch, { onConflict: "user_id" }), "user_settings");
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
    `items:done:${range?.[0] ?? "recent"}`,
  );
  // Subtasks finished along with their main task are part of that one line.
  const items = useMemo(() => (rows ?? []).filter((i) => !i.parent_id || !rows!.some((m) => m.id === i.parent_id && m.done_at === i.done_at)), [rows]);
  return { items, loading: rows === null };
}

// Completing goes through the Python API so repeating items get their next instance.
export const ITEM_COMPLETED = "planner:item-completed";

export async function undoItemCompletion(id: string) {
  const { data, error } = await db().rpc("undo_item_completion", { item_id: id });
  return mutate(Promise.resolve({ error: error ?? (data ? null : { message: "Task is already open or was deleted." }) }), ["items", "item_completions"]);
}

export async function convertItemToNote(id: string, title: string, body: string | null, areaId: string | null) {
  const { data, error } = await db().rpc("convert_item_to_note", {
    item_id: id, note_title: title, note_body: body, note_area: areaId,
  });
  return mutate(Promise.resolve({ error: error ?? (data ? null : { message: "Task is already complete or was deleted." }) }), ["items", "notes"]);
}

export async function completeItem(id: string) {
  if (isBrowserOffline()) {
    patchTableRows<Item>("items", (rows) => rows.filter((r) => r.id !== id));
    offlineQueue.enqueueCompleteItem(id);
    window.dispatchEvent(new CustomEvent(ITEM_COMPLETED, { detail: id }));
    return { next_due: null };
  }
  const { data } = await db().auth.getSession();
  const res = await fetch(api(`/api/items/${id}/complete`), {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` },
  }).catch((error) => {
    showError("Couldn't reach Helm. Try again.");
    throw error;
  });
  if (!res.ok) {
    showError(`Couldn't mark it done (${res.status}).`);
    throw new Error(await res.text());
  }
  changed(["items", "item_completions"]);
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
  const { rows, reload } = useTable<Project>("projects", () => db().from("projects").select("*").order("created_at"), [], "projects:all");
  return { projects: rows ?? [], loading: rows === null, reload };
}

/** Milestones for one goal, or for every goal when none is given (the review). */
export function useMilestones(goalId?: string) {
  const { rows, reload } = useTable<Milestone>("milestones", () => {
    const q = db().from("milestones").select("*").order("sort").order("created_at");
    return goalId ? q.eq("goal_id", goalId) : q;
  }, [goalId ?? "all"], `milestones:${goalId ?? "all"}`);
  return { milestones: rows ?? [], loading: rows === null, reload };
}

/** Every completion from a day on (local midnight), for the review's scorecard. */
export function useCompletionsSince(since: string) {
  const { rows } = useTable<Completion>("item_completions", () => {
    const [y, m, d] = since.split("-").map(Number);
    return db().from("item_completions").select("*").gte("completed_at", new Date(y, m - 1, d).toISOString());
  }, [since], `item_completions:since:${since}`);
  return rows;
}

/** When each goal last had a completed action (goals with none are absent). */
export function useGoalActivity() {
  const { rows } = useTable<GoalActivity>("item_completions", () => db().from("goal_last_activity").select("*"), [], "goal_last_activity:all");
  return rows;
}

/** The saved review for a week, if any. */
export function useReview(weekStart: string) {
  const { rows } = useTable<Review>("reviews", () => db().from("reviews").select("*").eq("week_start", weekStart), [weekStart], `reviews:${weekStart}`);
  return rows?.[0] ?? null;
}

export async function saveReviewSummary(weekStart: string, summary: string) {
  return mutate(db().from("reviews").upsert({ week_start: weekStart, summary }, { onConflict: "user_id,week_start" }), "reviews");
}

/** Where a goal lives: its project page. Goals outside a project no longer have a page. */
export const goalHref = (goal: { id: string; project_id: string | null }) => (goal.project_id ? `/projects/${goal.project_id}` : "/projects");

export function useGoals() {
  const { rows, reload } = useTable<Goal>("goals", () => db().from("goals").select("*").order("created_at"), [], "goals:all");
  return { goals: rows ?? [], loading: rows === null, reload };
}

/** An area's focuses, newest first. The first one with no end date is the current focus. */
export function useFocuses(areaId: string) {
  const { rows } = useTable<AreaFocus>(
    "area_focuses",
    () => db().from("area_focuses").select("*").eq("area_id", areaId).order("started_on", { ascending: false }).order("created_at", { ascending: false }),
    [areaId],
    `area_focuses:${areaId}`,
  );
  return { focuses: rows ?? [], loading: rows === null };
}

export function useFocusNotes(focusIds: string[]) {
  const key = focusIds.join(",");
  const { rows } = useTable<FocusNote>(
    "focus_notes",
    () => db().from("focus_notes").select("*").in("focus_id", focusIds.length ? focusIds : ["00000000-0000-0000-0000-000000000000"]).order("created_at"),
    [key],
    `focus_notes:${key}`,
  );
  return { notes: rows ?? [] };
}

/** The current focus of every area (one per area at most). */
export function useCurrentFocuses() {
  const { rows } = useTable<AreaFocus>("area_focuses", () => db().from("area_focuses").select("*").is("ended_on", null), [], "area_focuses:current");
  return { focuses: rows ?? [] };
}

export function useNotes() {
  const { rows, reload } = useTable<Note>(
    "notes",
    () => db().from("notes").select("*").order("updated_at", { ascending: false }),
    [],
    "notes:all",
  );
  return { notes: rows ?? [], loading: rows === null, reload };
}

// --- Notebooks (0047) -----------------------------------------------------------------------------------------

export function useNotebooks() {
  const { rows } = useTable<Notebook>("notebooks", () => db().from("notebooks").select("*").order("sort").order("created_at"), [], "notebooks:all");
  return { notebooks: rows ?? [], loading: rows === null };
}

/** The built-in notebooks are made once, the first time Notebooks opens. */
export const seedNotebooks = () => mutate(db().rpc("seed_notebooks_for_me"), "notebooks");

export const saveNotebook = (id: string, patch: Partial<Pick<Notebook, "name" | "icon" | "prompts" | "ai_read" | "find_commitments" | "ink">>) =>
  mutate(db().from("notebooks").update(patch).eq("id", id), "notebooks");

export async function addNotebook(name: string, sort: number) {
  const { data, error } = await db().from("notebooks").insert({ name: name.slice(0, 60), sort }).select("*").single();
  if (error) showError(error.message);
  changed("notebooks");
  return data as Notebook | null;
}

export const deleteNotebook = (id: string) => mutate(db().from("notebooks").delete().eq("id", id), ["notebooks", "notes"]);

/** Today's page in a notebook: the one already written today, or a new one with the notebook's prompts. */
export async function openTodaysEntry(book: Notebook, today: string, label: string): Promise<string | null> {
  const found = await db().from("notes").select("id").eq("notebook_id", book.id).eq("entry_date", today).limit(1);
  if (found.error) { showError(found.error.message); return null; }
  if (found.data?.[0]) return found.data[0].id as string;
  const defaultPrompts = book.key === "devotional" && book.prompts.length < 4
    ? ["What did I just read?", "What stuck out?", "How does this apply to me?", "Prayer"]
    : book.prompts.map((q) => (book.key === "devotional" && q === "What do I need to change?" ? "How does this apply to me?" : q));
  const { data, error } = await db().from("notes")
    .insert({ notebook_id: book.id, entry_date: today, title: `${book.name} · ${label}`, body: "", fields: defaultPrompts.map((q) => ({ q, a: "" })) })
    .select("id").single();
  if (error) showError(error.message);
  changed("notes");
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
  const { rows } = useTable<HelmContext>("helm_context", () => db().from("helm_context").select("*").eq("kind", "about"), [], "helm_context:about");
  const all = rows ?? [];
  return { sections: new Map(all.map((r) => [r.section as AboutSection, r])), loading: rows === null };
}

/** Keep Helm's draft beside the approved text; nothing Helm writes is sent to the AI until he approves it. */
export const saveAboutDraft = (existing: HelmContext | undefined, section: AboutSection, draft: string) =>
  mutate(
    existing
      ? db().from("helm_context").update({ draft, drafted_at: now() }).eq("id", existing.id)
      : db().from("helm_context").insert({ kind: "about", section, title: section, body: "", draft, drafted_at: now() }),
    "helm_context",
  );

export const approveAbout = (existing: HelmContext | undefined, section: AboutSection, body: string) =>
  mutate(
    existing
      ? db().from("helm_context").update({ body, draft: null, approved_at: now(), updated_at: now() }).eq("id", existing.id)
      : db().from("helm_context").insert({ kind: "about", section, title: section, body, approved_at: now() }),
    "helm_context",
  );

export const dismissAboutDraft = (existing: HelmContext) => mutate(db().from("helm_context").update({ draft: null }).eq("id", existing.id), "helm_context");

export const setAboutEnabled = (existing: HelmContext, enabled: boolean) =>
  mutate(db().from("helm_context").update({ enabled }).eq("id", existing.id), "helm_context");

export function useLifePlanDocs() {
  const { rows, reload } = useTable<LifePlanDoc>(
    "life_plan_docs",
    () => db().from("life_plan_docs").select("*").order("updated_at", { ascending: false }),
    [],
    "life_plan_docs:all",
  );
  return { docs: rows ?? [], loading: rows === null, reload };
}

export const OPEN_CAPTURE = "helm:open-capture";
export const openCapture = (mode?: "text" | "voice" | "photo") =>
  window.dispatchEvent(new CustomEvent(OPEN_CAPTURE, { detail: mode ?? "text" }));

export const OPEN_ASK_HELM = "helm:open-ask";
export const openAskHelm = (prompt?: string) =>
  window.dispatchEvent(new CustomEvent(OPEN_ASK_HELM, { detail: prompt ?? "" }));

export const OPEN_VOICE = "helm:open-voice";
export const openVoiceCapture = () => window.dispatchEvent(new Event(OPEN_VOICE));

// --- Instructions and context docs (Settings) -------------------------------------

export const INSTRUCTIONS_MAX = 8000; // GUIDANCE_INSTRUCTIONS_MAX in api/index.py
export const DOC_MAX = 20000; // per doc, as the database allows
export const DOCS_BUDGET = 16000; // GUIDANCE_DOCS_MAX: all enabled docs together

export function useCaptureTokens() {
  const { rows } = useTable<CaptureToken>(
    "capture_tokens",
    () => db().from("capture_tokens").select("id,label,created_at,last_used_at,revoked_at").order("created_at", { ascending: false }),
    [],
    "capture_tokens:all",
  );
  return { tokens: rows ?? [], loading: rows === null };
}

export const revokeCaptureToken = (id: string) =>
  mutate(db().from("capture_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", id), "capture_tokens");

export function useTeamworkConnection() {
  const { rows } = useTable<TeamworkConnection>(
    "work_brief_settings",
    () => db().from("work_brief_settings").select("user_id,site,teamwork_user_id,teamwork_name,enabled,created_at,updated_at"),
    [],
    "work_brief_settings:all",
  );
  return { settings: rows?.[0] ?? null, loading: rows === null };
}

export const disconnectTeamwork = (userId: string) =>
  mutate(db().from("work_brief_settings").delete().eq("user_id", userId), "work_brief_settings");


export function useHelmContext() {
  const { rows } = useTable<HelmContext>("helm_context", () => db().from("helm_context").select("*").order("created_at"), [], "helm_context:all");
  const all = (rows ?? []).filter((r) => r.kind !== "about");
  return { instructions: all.find((r) => r.kind === "instructions") ?? null, docs: all.filter((r) => r.kind === "doc"), loading: rows === null };
}

const now = () => new Date().toISOString();

export const saveInstructions = (existing: HelmContext | null, body: string) =>
  mutate(
    existing
      ? db().from("helm_context").update({ body, updated_at: now() }).eq("id", existing.id)
      : db().from("helm_context").insert({ kind: "instructions", body }),
    "helm_context",
  );

export const addContextDoc = (title: string, body: string) =>
  mutate(db().from("helm_context").insert({ kind: "doc", title: title.slice(0, 120), body: body.slice(0, DOC_MAX) }), "helm_context");

export const updateContextDoc = (id: string, patch: Partial<Pick<HelmContext, "title" | "body" | "enabled">>) =>
  mutate(db().from("helm_context").update({ ...patch, updated_at: now() }).eq("id", id), "helm_context");

export const deleteContextDoc = (id: string) => mutate(db().from("helm_context").delete().eq("id", id), "helm_context");

// --- Life Plan deck, Start the day, End the day (0045) -------------------------------------------------------

export function useLifeValues() {
  const { rows } = useTable<LifeValue>("life_values", () => db().from("life_values").select("*").order("sort"), [], "life_values:all");
  return { values: rows ?? [], loading: rows === null };
}

/** His six values are seeded once, the first time anything asks for them. */
export const seedValues = () => mutate(db().rpc("seed_values"), "life_values");

export function useDeckCards() {
  const { rows } = useTable<DeckCard>("deck_cards", () => db().from("deck_cards").select("*").order("kind").order("sort"), [], "deck_cards:all");
  return { cards: rows ?? [], loading: rows === null };
}

/** Check-ins from a day on (the deck streak and the Weekly Review read these). */
export function useCheckins(from: string) {
  const { rows } = useTable<DayCheckin>("day_checkins", () => db().from("day_checkins").select("*").gte("day", from).order("day"), [from], `day_checkins:${from}`);
  return { checkins: rows ?? [], loading: rows === null };
}

/** Write part of a day's check-in, making the row if it isn't there yet. */
export const saveCheckin = (day: string, patch: Partial<Omit<DayCheckin, "id" | "day">>) =>
  mutate(db().from("day_checkins").upsert({ day, ...patch }, { onConflict: "user_id,day" }), "day_checkins");

/** Tick one Start the day step for a day, keeping the others. */
export async function tickStartStep(step: StartStep, day = toISO(new Date())) {
  const { data } = await db().from("day_checkins").select("start_done").eq("day", day).maybeSingle();
  const done: string[] = data?.start_done ?? [];
  if (done.includes(step)) return;
  await saveCheckin(day, { start_done: [...done, step] as StartStep[] });
}

// --- Task batches (Tasks page, 0050) ---------------------------------------------------------------------

let batchesSeeded = false;

/** His batches in order; the four defaults are made the first time none are found. */
export function useBatches() {
  const { rows, reload } = useTable<TaskBatch>("task_batches", () => db().from("task_batches").select("*").order("sort_order").order("created_at"), [], "task_batches:all");
  useEffect(() => {
    if (rows && rows.length === 0 && !batchesSeeded) {
      batchesSeeded = true;
      void mutate(db().rpc("seed_task_batches"), "task_batches");
    }
  }, [rows]);
  const batches = useMemo(() => (rows ?? []).map((b) => ({ ...b, color: paletteColor(b.color) })), [rows]);
  return { batches, loading: rows === null, reload };
}

/** Add a batch (no id) or change one. */
export async function saveBatch(batch: Partial<Omit<TaskBatch, "created_at" | "is_default">> & { id?: string }) {
  const { id, ...patch } = batch;
  return id
    ? mutate(db().from("task_batches").update(patch).eq("id", id), "task_batches")
    : mutate(db().from("task_batches").insert(patch), "task_batches");
}

/** A batch by name for Help me batch: the existing one (any case) or a new one. Returns its id, or null on error. */
export async function ensureBatch(name: string, existing: Pick<TaskBatch, "id" | "name" | "color" | "sort_order">[], colors: string[], prefer?: string) {
  const clean = name.trim().slice(0, 40);
  const hit = existing.find((b) => b.name.trim().toLowerCase() === clean.toLowerCase());
  if (hit) return hit.id;
  const used = new Set(existing.map((b) => b.color.toLowerCase()));
  const color = prefer ?? colors.find((c) => !used.has(c.toLowerCase())) ?? colors[existing.length % colors.length];
  const sort_order = Math.max(0, ...existing.map((b) => b.sort_order)) + 1;
  const { data, error } = await db().from("task_batches").insert({ name: clean, color, sort_order }).select("id").single();
  if (error) { showError(error.message); return null; }
  changed("task_batches");
  return (data as { id: string }).id;
}

/** Remove a batch; its tasks become unbatched (the database sets batch_id to null). */
export const deleteBatch = (id: string) => mutate(db().from("task_batches").delete().eq("id", id), ["task_batches", "items"]);

/** Put tasks into a batch (or none). */
export const setBatch = (ids: string[], batchId: string | null) =>
  mutate(db().from("items").update({ batch_id: batchId }).in("id", ids), "items");

// --- Part 5: Days off & Teamwork moves (0055, 0060) ---------------------------------------------------

export function useDaysOff() {
  const { rows } = useTable<DayOff>(
    "days_off",
    () => db().from("days_off").select("*").order("start_date"),
    [],
    "days_off:all",
  );
  return { daysOff: rows ?? [], loading: rows === null };
}

export const addDayOff = (start_date: string, end_date = start_date, label = "Day off") =>
  mutate(
    db().from("days_off").insert({
      start_date,
      end_date: end_date >= start_date ? end_date : start_date,
      label: label.trim().slice(0, 80) || "Day off",
    }),
    "days_off",
  );

export const deleteDayOff = (id: string) =>
  mutate(db().from("days_off").delete().eq("id", id), "days_off");

/** Tasks moved to Teamwork on a given local day (counted in E3's day total). */
export function useTeamworkMoves(day: string) {
  const { rows } = useTable<TeamworkMove>(
    "teamwork_moves",
    () => {
      const [y, m, d] = day.split("-").map(Number);
      const start = new Date(y, m - 1, d).toISOString();
      const end = new Date(y, m - 1, d + 1).toISOString();
      return db().from("teamwork_moves").select("*").gte("moved_at", start).lt("moved_at", end).order("moved_at", { ascending: false });
    },
    [day],
    `teamwork_moves:${day}`,
  );
  return { moves: rows ?? [], loading: rows === null };
}
