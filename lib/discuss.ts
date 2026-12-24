"use client";

import { api } from "./app-shell";
import { authHeaders } from "./integrations";
import { showError } from "./data";
import type { CompanionRole } from "./companion";

export type DiscussTopic = {
  id: string;
  title: string;
  summary: string;
  project_id: string | null;
  area_id: string | null;
  companion?: CompanionRole;
  pinned?: boolean;
  created_at: string;
  updated_at: string;
};

export type DiscussMessage = {
  id: string;
  topic_id: string;
  role: "user" | "assistant";
  body: string;
  created_at: string;
};

async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(api(url), {
    ...init,
    headers: {
      ...(await authHeaders()),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const msg = typeof data?.detail === "string" ? data.detail : `Request failed (${res.status}).`;
    showError(msg);
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function fetchDiscussTopics(): Promise<DiscussTopic[]> {
  const data = await apiJson<{ topics: DiscussTopic[] }>("/api/discuss/topics");
  return data.topics ?? [];
}

export async function createDiscussTopic(payload: {
  title: string;
  project_id?: string | null;
  area_id?: string | null;
  companion?: CompanionRole;
  pinned?: boolean;
}): Promise<DiscussTopic> {
  const data = await apiJson<{ topic: DiscussTopic }>("/api/discuss/topics", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.topic;
}

export async function updateDiscussTopic(
  id: string,
  patch: {
    title?: string;
    project_id?: string | null;
    area_id?: string | null;
    companion?: CompanionRole;
    pinned?: boolean;
  },
): Promise<DiscussTopic> {
  const data = await apiJson<{ topic: DiscussTopic }>(`/api/discuss/topics/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return data.topic;
}

export async function fetchDiscussTopic(id: string): Promise<{ topic: DiscussTopic; messages: DiscussMessage[] }> {
  return apiJson<{ topic: DiscussTopic; messages: DiscussMessage[] }>(`/api/discuss/topics/${encodeURIComponent(id)}`);
}

export async function deleteDiscussTopic(id: string): Promise<void> {
  await apiJson(`/api/discuss/topics/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function sendDiscussMessage(
  topicId: string,
  body: string,
  companion?: CompanionRole,
): Promise<{ topic: DiscussTopic; user_message: DiscussMessage; assistant_message: DiscussMessage }> {
  return apiJson(`/api/discuss/topics/${encodeURIComponent(topicId)}/messages`, {
    method: "POST",
    body: JSON.stringify(companion ? { body, companion } : { body }),
  });
}

export function formatTopicDate(iso: string, todayIso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const localIso = d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  if (localIso === todayIso) return "Today";
  const [ty, tm, td] = todayIso.split("-").map(Number);
  const yest = new Date(ty, tm - 1, td - 1).toLocaleDateString("en-CA");
  if (localIso === yest) return "Yesterday";
  return d.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
}
