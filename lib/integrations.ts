"use client";

import { api } from "./app-shell";
import { db, showError } from "./data";
import { audioFileName, problemFromResponse, VoiceError } from "./voice";
import type { ActionKind, ActionSpec, NoteField, ReflectionTurn, Repeat } from "./types";

export async function authHeaders(): Promise<HeadersInit> {
  const { data } = await db().auth.getSession();
  return { Authorization: `Bearer ${data.session?.access_token ?? ""}` };
}

export type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  all_day: boolean;
  calendar_name?: string;
  /** Google calendar id; `id` is "<calendar_id>:<event id>". */
  calendar_id?: string;
  /** The person's own main calendar (Helm doesn't offer to hide all of it). */
  calendar_primary?: boolean;
  /** "<calendar_id>:<recurring event id>" for an occurrence of a repeating event. */
  series_id?: string | null;
  color?: string | null;
  /** I said no to this one. */
  declined?: boolean;
  /** Timed event with at least one other person that I have not declined (see is_meeting in api/index.py). */
  meeting?: boolean;
  /** My own solo event on a calendar I can edit: Helm may delete it (never a meeting with others). */
  can_delete?: boolean;
  /** My own event on a calendar I can edit: Helm may move or rename it. */
  can_edit?: boolean;
};

/** Read only: Helm shows meetings and never changes Google Calendar (since PR 91). */
export const GOOGLE_SCOPES = "https://www.googleapis.com/auth/calendar.readonly";

/** Google sign-in again with calendar access; comes back to the page it started on. */
export async function connectGoogleCalendar() {
  const supabase = db();
  const back = encodeURIComponent(window.location.pathname);
  await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}/auth/callback?next=${back}`,
      scopes: GOOGLE_SCOPES,
      queryParams: { access_type: "offline", prompt: "consent" },
    },
  });
}

export async function fetchCalendarEvents(start: string, end: string): Promise<{ connected: boolean; can_write?: boolean; events: CalendarEvent[] }> {
  const res = await fetch(api(`/api/calendar/events?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`), {
    headers: await authHeaders(),
  });
  if (!res.ok) return { connected: false, events: [] };
  return res.json();
}

export async function askHelm(question: string): Promise<string> {
  const res = await fetch(api("/api/ai/ask"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
  if (!res.ok) {
    const msg = await res.text();
    showError(msg || "Ask Helm request failed.");
    throw new Error(msg);
  }
  const data = (await res.json()) as { answer: string };
  return data.answer;
}

/** Tidy a raw dictation into clean capture lines. Returns null when the cleanup call fails (the caller keeps the raw text). */
export async function cleanDictation(text: string): Promise<string[] | null> {
  try {
    const res = await fetch(api("/api/ai/clean-dictation"), {
      method: "POST",
      headers: { ...(await authHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { lines?: string[] };
    return data.lines?.length ? data.lines : null;
  } catch {
    return null;
  }
}

/** Make a capture token for the Apple Shortcut. The token comes back this once; Helm keeps only its hash. */
export async function createCaptureToken(label: string): Promise<{ id: string; label: string; token: string }> {
  const res = await fetch(api("/api/capture/tokens"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ label }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.detail === "string" ? body.detail : "Helm couldn't make a capture token. Try again.");
  return body;
}

/** The words in a recording ("" when nothing was said). Throws a VoiceError naming what went wrong. */
export async function transcribeAudio(blob: Blob): Promise<string> {
  const form = new FormData();
  form.append("file", blob, audioFileName(blob.type));
  let res: Response;
  try {
    res = await fetch(api("/api/ai/transcribe"), {
      method: "POST",
      headers: await authHeaders(),
      body: form,
      signal: AbortSignal.timeout(100_000), // Longer than the server's own two tries.
    });
  } catch {
    throw new VoiceError(navigator.onLine === false ? "offline" : "service_down");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new VoiceError(problemFromResponse(res.status, body));
  if (typeof body?.text !== "string") throw new VoiceError("service_down");
  return body.text;
}

export async function extractImageList(file: File): Promise<string[]> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(api("/api/ai/extract-image"), {
    method: "POST",
    headers: await authHeaders(),
    body: form,
  });
  if (!res.ok) throw new Error(await res.text());
  const data = (await res.json()) as { lines: string[] };
  return data.lines;
}

/** Handwritten pages (PNG, in order) as an entry title and body HTML. Saves nothing. */
export async function transcribeInk(pages: Blob[]): Promise<{ title: string; html: string }> {
  const form = new FormData();
  pages.forEach((b, i) => form.append("files", b, `page-${i + 1}.png`));
  const res = await fetch(api("/api/ai/transcribe-ink"), { method: "POST", headers: await authHeaders(), body: form });
  if (!res.ok) {
    showError("Helm couldn't read those pages. Try again.");
    throw new Error(await res.text());
  }
  return (await res.json()) as { title: string; html: string };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function enablePushNotifications(): Promise<boolean> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    showError("Push notifications are not supported in this browser. On iPhone, add Helm to your Home Screen first.");
    return false;
  }
  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidKey) {
    showError("NEXT_PUBLIC_VAPID_PUBLIC_KEY is not configured in Vercel.");
    return false;
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    showError("Notification permission was not granted.");
    return false;
  }
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
  }));
  const json = sub.toJSON();
  const res = await fetch(api("/api/push/subscribe"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: json.endpoint,
      p256dh: json.keys?.p256dh ?? "",
      auth: json.keys?.auth ?? "",
      device_label: navigator.userAgent.includes("Mobile") ? "Phone" : "Desktop",
    }),
  });
  if (!res.ok) {
    showError("Failed to save push subscription.");
    return false;
  }
  return true;
}

export async function sendTestNotification(): Promise<{ sent: number; devices: number }> {
  const res = await fetch(api("/api/push/test"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Helm",
      body: "Notifications are live on this device.",
      url: "/actions",
    }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

/** Check a Teamwork API key and save it server-side (the browser never reads it back). */
export async function connectTeamwork(site: string, apiKey: string): Promise<{ site: string; name: string | null }> {
  const res = await fetch(api("/api/teamwork/connect"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ site, api_key: apiKey }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.detail === "string" ? body.detail : "Helm couldn't connect Teamwork. Try again.");
  return body;
}


// --- Result-first projects (project page): Helm finds ideas, sharpens them into actions, groups and orders them,
// suggests actions for a part. Nothing is saved by these calls; the page saves what Ryan keeps.

async function projectAi<T>(path: string, body: object, fallback: string): Promise<T> {
  const res = await fetch(api(`/api/ai/project/${path}`), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = fallback;
    try { msg = ((await res.json()) as { detail?: string }).detail || fallback; } catch { /* keep fallback */ }
    showError(typeof msg === "string" ? msg : fallback);
    throw new Error(String(msg));
  }
  return (await res.json()) as T;
}

export type ActionDraft = { title: string; est_min: number | null };

/** An idea Helm found for the result, from a web search where one ran: what worked for others, with its source. */
export type IdeaSuggestion = { title: string; why: string; source_title: string | null; source_url: string | null };

/** An idea rewritten as an action (see clean_action in api/index.py). Slots it couldn't know come back as asks. */
export type SharpenDraft = {
  id: string;
  title: string;
  kind: ActionKind;
  repeat: Repeat;
  repeat_days: number[] | null;
  at: string | null;
  minutes: number | null;
  spec: ActionSpec;
  suggest: "must" | "maybe";
};

export type GroupDraft = { name: string; why: string; ids: string[] };

/** Ideas for reaching the project's result, from a web search of what has worked for others. Nothing is saved. */
export const findIdeas = (projectId: string) =>
  projectAi<{ ideas: IdeaSuggestion[]; searched: boolean }>("ideas", { project_id: projectId }, "Helm couldn't find ideas.");

/** Helm's rewrite of the given ideas as actions he can do. Nothing is saved. */
export const sharpenIdeas = (projectId: string, ids: string[]) =>
  projectAi<{ actions: SharpenDraft[] }>("sharpen-ideas", { project_id: projectId, ids }, "Helm couldn't sharpen these.").then((r) => r.actions);

/** Groups (the project's parts) for its Musts and Maybes, in the order to do them. Nothing is saved. */
export const groupIdeas = (projectId: string) =>
  projectAi<{ note: string; groups: GroupDraft[] }>("group", { project_id: projectId }, "Helm couldn't group these.");

export const suggestPartActions = (projectId: string, part: string) =>
  projectAi<{ actions: ActionDraft[] }>("actions", { project_id: projectId, part }, "Helm couldn't suggest actions.").then((r) => r.actions);

// --- Life Plan deck: Helm drafts cards from his Life Plan documents and a line per value (nothing saved here).

export type DeckDraft = {
  cards: { kind: "mission" | "resolution" | "financial"; title: string; body: string }[];
  values: { name: string; looks_like: string }[];
};

export async function draftDeck(): Promise<DeckDraft> {
  const res = await fetch(api("/api/ai/deck/draft"), { method: "POST", headers: await authHeaders() });
  if (!res.ok) {
    const detail = await res.json().then((j: { detail?: unknown }) => (typeof j.detail === "string" ? j.detail : ""), () => "");
    showError(detail || "Helm couldn't draft the cards.");
    throw new Error(detail);
  }
  return (await res.json()) as DeckDraft;
}

// --- Teamwork: this week's commitments (read only) and Send to Teamwork -------------------------------------
export type TeamworkTask = {
  id: number; name: string; due: string | null; overdue: boolean; project_id: string | null; project: string;
  tasklist: string | null; est_min: number | null; url: string;
};
export type TeamworkRef = { id: string; name: string };

async function teamworkJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { ...(await authHeaders()), ...(init?.body ? { "Content-Type": "application/json" } : {}) } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.detail === "string" ? body.detail : "Helm couldn't reach Teamwork. Try again.");
  return body as T;
}

export const teamworkWeek = (start: string) =>
  teamworkJson<{ site: string; tasks: TeamworkTask[] }>(`/api/teamwork/week?start=${start}`);
export const teamworkProjects = () => teamworkJson<{ projects: TeamworkRef[] }>("/api/teamwork/projects").then((r) => r.projects);
export const teamworkTasklists = (projectId: string) =>
  teamworkJson<{ tasklists: TeamworkRef[] }>(`/api/teamwork/projects/${projectId}/tasklists`).then((r) => r.tasklists);
/** Makes the task in Teamwork (assigned to Ryan) and removes it from Helm. */
/** `names` are for Helm's own record of the move (teamwork_moves). */
export const sendToTeamwork = (itemId: string, tasklistId: string, dueDate: string | null, names: { project?: string; tasklist?: string } = {}) =>
  teamworkJson<{ task_id: string; url: string; removed: boolean; subtasks_left?: number }>("/api/teamwork/send", {
    method: "POST", body: JSON.stringify({ item_id: itemId, tasklist_id: tasklistId, due_date: dueDate, ...names }),
  });

// --- Phase 5: About me drafts and coaching commitments (advisory; the page saves) --------------------------------
export type AboutDraft = { section: "who" | "matters" | "work" | "lately"; body: string };

export async function draftAbout(sections?: AboutDraft["section"][]): Promise<AboutDraft[]> {
  const res = await fetch(api("/api/ai/about/draft"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify(sections ? { sections } : {}),
  });
  if (!res.ok) {
    const detail = await res.json().then((j: { detail?: unknown }) => (typeof j.detail === "string" ? j.detail : ""), () => "");
    showError(detail || "Helm couldn't draft About me.");
    throw new Error(detail);
  }
  return ((await res.json()) as { sections: AboutDraft[] }).sections;
}

export type Commitment = { title: string; when: "today" | "tomorrow" | "week" | "next_week" | null };

export async function findCommitments(text: string): Promise<Commitment[]> {
  const res = await fetch(api("/api/ai/commitments"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) {
    showError("Helm couldn't read the commitments. Try again.");
    throw new Error(await res.text());
  }
  return ((await res.json()) as { commitments: Commitment[] }).commitments;
}

// --- Part 3: Ask Helm saved chat, approvals, undo & AI models -----------------------------------

export async function fetchTodayChat(day: string): Promise<{
  thread: import("./types").ChatThread;
  messages: import("./types").ChatMessageRecord[];
  proposals: import("./types").ChatProposal[];
}> {
  const res = await fetch(api(`/api/chat/today?day=${encodeURIComponent(day)}`), {
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function postChatMessage(payload: {
  text: string;
  original_transcript?: string | null;
  day?: string;
  mode?: "chat" | "replan";
}): Promise<{
  thread: import("./types").ChatThread;
  user_message: import("./types").ChatMessageRecord;
  assistant_message: import("./types").ChatMessageRecord;
  proposal: import("./types").ChatProposal | null;
  mutated: boolean;
}> {
  const res = await fetch(api("/api/chat/message"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = await res.json().then((j: { detail?: unknown }) => (typeof j.detail === "string" ? j.detail : ""), () => "");
    const msg = detail || "Helm can't be reached right now. Try again.";
    showError(msg);
    throw new Error(msg);
  }
  return res.json();
}

export async function postChatUndo(messageId: string, actionIndex: number): Promise<{
  message: import("./types").ChatMessageRecord;
  already_undone: boolean;
}> {
  const res = await fetch(api("/api/chat/undo"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ message_id: messageId, action_index: actionIndex }),
  });
  if (!res.ok) {
    const detail = await res.json().then((j: { detail?: unknown }) => (typeof j.detail === "string" ? j.detail : ""), () => "");
    const msg = detail || "Couldn't undo that change.";
    showError(msg);
    throw new Error(msg);
  }
  return res.json();
}

export async function approveProposalApi(proposalId: string): Promise<{
  proposal: import("./types").ChatProposal;
  applied: import("./types").ChatAction[];
}> {
  const res = await fetch(api(`/api/chat/proposals/${encodeURIComponent(proposalId)}/approve`), {
    method: "POST",
    headers: await authHeaders(),
  });
  if (!res.ok) {
    const detail = await res.json().then((j: { detail?: unknown }) => (typeof j.detail === "string" ? j.detail : ""), () => "");
    const msg = detail || "Couldn't apply those changes.";
    showError(msg);
    throw new Error(msg);
  }
  return res.json();
}

export async function cancelProposalApi(proposalId: string): Promise<{
  proposal: import("./types").ChatProposal;
}> {
  const res = await fetch(api(`/api/chat/proposals/${encodeURIComponent(proposalId)}/cancel`), {
    method: "POST",
    headers: await authHeaders(),
  });
  if (!res.ok) {
    showError("Couldn't dismiss that approval.");
    throw new Error(await res.text());
  }
  return res.json();
}

export async function fetchAiModels(): Promise<{
  models: import("./types").AiModelOption[];
  default_model: string;
  current_model: string | null;
}> {
  const res = await fetch(api("/api/chat/models"), { headers: await authHeaders() });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// --- Part 4: Morning ritual daily brief & Up next (0059) ----------------------------------------

export type MorningBriefResponse = {
  day: string;
  daily_brief: string;
  up_next_ids: string[];
  cached: boolean;
};

export async function fetchMorningBrief(day: string, refresh = false): Promise<MorningBriefResponse> {
  const res = await fetch(api("/api/morning/brief"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ day, refresh }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// --- Part 5: Workday wrap date suggestions & Daily review Tonight line (0060) ------------------

export async function fetchWrapSuggestions(day: string, itemIds?: string[]): Promise<{ day: string; suggestions: Record<string, string> }> {
  const res = await fetch(api("/api/wrap/suggest"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ day, item_ids: itemIds }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

export async function fetchTonightNote(day: string, refresh = false): Promise<{ day: string; tonight_note: string; cached: boolean }> {
  const res = await fetch(api("/api/review/tonight"), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ day, refresh }),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// --- Devotional and Personal development, talked through with Helm (0063) ----------------------

async function reflect<T>(path: "turn" | "write", notebookId: string, fields: NoteField[], chat: ReflectionTurn[], ms: number): Promise<T> {
  const res = await fetch(api(`/api/reflect/${path}`), {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({
      notebook_id: notebookId,
      fields: fields.map(({ q, a }) => ({ q, a })),
      chat: chat.filter((t) => t.role !== "saved").map(({ role, text }) => ({ role, text })),
    }),
    signal: AbortSignal.timeout(ms),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

/** Helm's next line, and which of the entry's questions (0-based) it is asking about. */
export const reflectTurn = (notebookId: string, fields: NoteField[], chat: ReflectionTurn[]) =>
  reflect<{ reply: string; question: number | null }>("turn", notebookId, fields, chat, 25_000);

/** The conversation written up as his own entry: one answer per question. */
export const reflectWrite = (notebookId: string, fields: NoteField[], chat: ReflectionTurn[]) =>
  reflect<{ answers: string[] }>("write", notebookId, fields, chat, 50_000).then((r) => r.answers);
