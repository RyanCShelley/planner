"use client";

import { changed, db, mutate, showError } from "./data";
import { authHeaders } from "./integrations";
import { notify } from "./task-moves";
import type { Item } from "./types";

/** One group Helm found: the same task twice (merge) or different steps toward one thing (chunk). */
export type SimilarGroup = { kind: "merge" | "chunk"; ids: string[]; title: string; reason?: string };

/** One AI call over the given open tasks (Find similar, and Organize with Helm). Advisory: Ryan decides. */
export async function findSimilar(items: Item[]): Promise<SimilarGroup[]> {
  if (items.length < 2) return [];
  const chunks = [...new Set(items.map((i) => i.chunk).filter((c): c is string => !!c))];
  const res = await fetch("/api/ai/similar", {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ items: items.slice(0, 60).map(({ id, title, chunk }) => ({ id, title, chunk: chunk ?? null })), chunks }),
  });
  if (!res.ok) throw new Error((await res.text()) || "Helm couldn't look for similar tasks.");
  const data = (await res.json()) as { groups?: SimilarGroup[] };
  return data.groups ?? [];
}

const isHtml = (text: string) => /<\/?[a-z][^>]*>/i.test(text);
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The merged task's notes: the kept task's notes, then each other task's notes under "From <its title>:".
 * Rich-text (HTML) notes stay HTML; plain notes stay plain.
 */
export function combineNotes(keep: Item, others: Item[]): string | null {
  const parts = [keep, ...others].filter((i) => i.notes?.trim());
  if (!parts.length) return null;
  if (parts.length === 1 && parts[0].id === keep.id) return keep.notes;
  const html = parts.some((i) => isHtml(i.notes!));
  return parts.map((i) => {
    const body = html && !isHtml(i.notes!) ? `<p>${escape(i.notes!)}</p>` : i.notes!;
    if (i.id === keep.id) return body;
    return html ? `<p><em>From “${escape(i.title)}”:</em></p>${body}` : `From “${i.title}”:\n${body}`;
  }).join(html ? "" : "\n\n");
}

/** Sum of the estimates, or null when none has one (what the database will save). */
export const mergedEstimate = (items: Item[]) =>
  items.some((i) => i.est_min) ? items.reduce((sum, i) => sum + (i.est_min ?? 0), 0) : null;

/** Folds `others` into `keep` (one transaction, see merge_items in migration 0034). */
export async function mergeTasks(keep: Item, others: Item[], title: string): Promise<boolean> {
  const { error } = await db().rpc("merge_items", {
    keep_id: keep.id,
    merge_ids: others.map((o) => o.id),
    new_title: title.trim(),
    new_notes: combineNotes(keep, others) ?? "",
  });
  if (error) {
    showError(error.message);
    return false;
  }
  changed();
  notify({ message: `Merged ${others.length + 1} tasks` });
  return true;
}

/** Puts tasks in one chunk (the same label), with Undo. */
export async function chunkTasks(items: Item[], label: string): Promise<boolean> {
  const chunk = label.trim().slice(0, 80);
  if (!chunk || !items.length) return false;
  const before = items.map((i) => [i.id, i.chunk ?? null] as const);
  const ok = await mutate(db().from("items").update({ chunk }).in("id", items.map((i) => i.id)));
  if (ok) notify({
    message: `Chunked ${items.length} as “${chunk}”`,
    undo: () => void Promise.all(before.map(([id, c]) => db().from("items").update({ chunk: c }).eq("id", id))).then(changed),
  });
  return ok;
}

/** Saves a dragged order ("My order"). */
export async function saveOrder(ids: string[]): Promise<boolean> {
  return mutate(db().rpc("reorder_items", { ids }));
}
