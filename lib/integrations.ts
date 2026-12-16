"use client";

import { db, showError } from "./data";
import type { ChunkOrder, PartAsk, PartKind } from "./types";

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
  /** Timed event with at least one other person that I have not declined (see is_meeting in api/index.py). */
  meeting?: boolean;
  /** My own solo event on a calendar I can edit: Helm may delete it (never a meeting with others). */
  can_delete?: boolean;
  /** My own event on a calendar I can edit: Helm may move or rename it. */
  can_edit?: boolean;
};

/** Read events, plus change the person's own events (move, rename, delete). */
export const GOOGLE_SCOPES = "https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events";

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
  const res = await fetch(`/api/calendar/events?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`, {
    headers: await authHeaders(),
  });
  if (!res.ok) return { connected: false, events: [] };
  return res.json();
}

/** "needs_write" = Helm must be allowed to edit Google Calendar first (sign in to Google again). */
export type CalendarWriteResult = "ok" | "needs_write" | "failed";

async function calendarWrite(path: string, body: unknown): Promise<CalendarWriteResult> {
  const res = await fetch(path, {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return "ok";
  const detail = await res.json().then((j: { detail?: string }) => j.detail ?? "", () => "");
  if (res.status === 403 && detail === "calendar_write_needed") return "needs_write";
  showError(detail || "Google Calendar didn't accept the change.");
  return "failed";
}

/** Delete one of my own solo events from Google Calendar. */
export const deleteCalendarEvent = (id: string) => calendarWrite("/api/calendar/event/delete", { id });

/** Move (and rename) the Google event a slot took over, so Google matches the slot. */
export const moveCalendarEvent = (id: string, date: string, startTime: string, lengthMin: number, title?: string) =>
  calendarWrite("/api/calendar/event/move", { id, date, start_time: startTime.slice(0, 5), length_min: lengthMin, title });

let slotHintShown = false;

/**
 * Put a slot on Google Calendar as busy (or move or remove it there) so it matches the slot. Quiet when Google
 * isn't connected; asks once per visit for edit access when it's missing. `gcalEventId` is for a slot that
 * was just deleted.
 */
export async function syncSlot(blockId: string, gcalEventId?: string | null) {
  const res = await fetch("/api/calendar/slot-sync", {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ block_id: blockId, gcal_event_id: gcalEventId ?? null }),
  }).catch(() => null);
  if (!res || res.ok || res.status === 404) return;
  const detail = await res.json().then((j: { detail?: string }) => j.detail ?? "", () => "");
  if (res.status === 403 && detail === "calendar_write_needed") {
    if (!slotHintShown) showError("Slots aren't on Google Calendar yet. Open one of your own events and choose Allow editing.");
    slotHintShown = true;
    return;
  }
  showError(detail || "Couldn't put the slot on Google Calendar.");
}

export async function askHelm(question: string): Promise<string> {
  const res = await fetch("/api/ai/ask", {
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
    const res = await fetch("/api/ai/clean-dictation", {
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
  const res = await fetch("/api/capture/tokens", {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ label }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.detail === "string" ? body.detail : "Helm couldn't make a capture token. Try again.");
  return body;
}

export async function transcribeAudio(blob: Blob, filename = "capture.webm"): Promise<string> {
  const form = new FormData();
  form.append("file", blob, filename);
  const res = await fetch("/api/ai/transcribe", {
    method: "POST",
    headers: await authHeaders(),
    body: form,
  });
  if (!res.ok) throw new Error(await res.text());
  const data = (await res.json()) as { text: string };
  return data.text;
}

export async function extractImageList(file: File): Promise<string[]> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/ai/extract-image", {
    method: "POST",
    headers: await authHeaders(),
    body: form,
  });
  if (!res.ok) throw new Error(await res.text());
  const data = (await res.json()) as { lines: string[] };
  return data.lines;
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
  const res = await fetch("/api/push/subscribe", {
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
  const res = await fetch("/api/push/test", {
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
  const res = await fetch("/api/teamwork/connect", {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ site, api_key: apiKey }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.detail === "string" ? body.detail : "Helm couldn't connect Teamwork. Try again.");
  return body;
}


// --- Break it down (project page): Helm interviews, drafts parts, orders them, suggests actions. Nothing is saved
// by these calls; the page saves what Ryan keeps.

async function projectAi<T>(path: string, body: object, fallback: string): Promise<T> {
  const res = await fetch(`/api/ai/project/${path}`, {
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

/** A typed part as Helm drafts it (see clean_part in api/index.py). */
export type PartDraft = Omit<ChunkOrder, "waits_on" | "discipline_id"> & { name: string; kind: PartKind; suggested: string[]; asks: PartAsk[] };
export type Dropped = { name: string; why: string };
export type Sharpened = { result: string; measures: string[]; asks: string[] };
export type PartOrder = { name: string; why: string; waits_on: string[] };
export type ActionDraft = { title: string; est_min: number | null };

export const interviewProject = (projectId: string) =>
  projectAi<{ questions: string[] }>("interview", { project_id: projectId }, "Helm couldn't come up with questions.").then((r) => r.questions);

export const draftParts = (projectId: string, answers: { q: string; a: string }[]) =>
  projectAi<{ parts: PartDraft[]; dropped: Dropped[] }>("parts", { project_id: projectId, answers }, "Helm couldn't draft parts.");

export const sharpenResult = (projectId: string) =>
  projectAi<Sharpened>("sharpen", { project_id: projectId }, "Helm couldn't sharpen the result.");

/** One vague ("open") part made concrete from his answer: 1 or 2 typed parts. */
export const refinePart = (projectId: string, name: string, answer: string) =>
  projectAi<{ parts: PartDraft[] }>("part", { project_id: projectId, name, answer }, "Helm couldn't turn that into a part.").then((r) => r.parts);

export const orderParts = (projectId: string) =>
  projectAi<{ note: string; parts: PartOrder[] }>("order", { project_id: projectId }, "Helm couldn't order the parts.");

export const suggestPartActions = (projectId: string, part: string) =>
  projectAi<{ actions: ActionDraft[] }>("actions", { project_id: projectId, part }, "Helm couldn't suggest actions.").then((r) => r.actions);

// --- Life Plan deck: Helm drafts cards from his Life Plan documents and a line per value (nothing saved here).

export type DeckDraft = {
  cards: { kind: "mission" | "resolution" | "financial"; title: string; body: string }[];
  values: { name: string; looks_like: string }[];
};

export async function draftDeck(): Promise<DeckDraft> {
  const res = await fetch("/api/ai/deck/draft", { method: "POST", headers: await authHeaders() });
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
export const sendToTeamwork = (itemId: string, tasklistId: string, dueDate: string | null) =>
  teamworkJson<{ task_id: string; url: string; removed: boolean }>("/api/teamwork/send", {
    method: "POST", body: JSON.stringify({ item_id: itemId, tasklist_id: tasklistId, due_date: dueDate }),
  });

/** Plan the week, Batch: Helm proposes a heading and Work/Personal for each loose item. Saves nothing. */
export async function aiBatch(ids: string[], headings: string[]): Promise<{ id: string; heading: string; work: boolean }[]> {
  const res = await fetch("/api/ai/batch", {
    method: "POST", headers: { ...(await authHeaders()), "Content-Type": "application/json" }, body: JSON.stringify({ ids, headings }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = typeof body?.detail === "string" ? body.detail : "Helm couldn't group these. Try again.";
    showError(detail);
    throw new Error(detail);
  }
  return body.items;
}

// --- Phase 5: About me drafts and coaching commitments (advisory; the page saves) --------------------------------
export type AboutDraft = { section: "who" | "matters" | "work" | "lately"; body: string };

export async function draftAbout(sections?: AboutDraft["section"][]): Promise<AboutDraft[]> {
  const res = await fetch("/api/ai/about/draft", {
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
  const res = await fetch("/api/ai/commitments", {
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
