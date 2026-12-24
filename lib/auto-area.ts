"use client";

import { api } from "./app-shell";
import { changed, db, mutate, patchTableRows, showError } from "./data";
import { authHeaders } from "./integrations";
import { isBrowserOffline, offlineQueue } from "./offline-queue";
import { notify } from "./task-moves";
import type { Item } from "./types";

/**
 * Captured tasks are filed by Helm right away (one small AI call): an area for the ones without one, and, with
 * Teamwork connected, work ones go to Today's Teamwork group. The toast's Change button corrects it in one tap.
 * Only tasks still without an area get one, so a choice made in the meantime wins.
 */
export async function fileAreas(ids: string[]): Promise<void> {
  if (!ids.length) return;
  let suggestions: { id: string; area_id?: string; area?: string; work?: boolean }[] = [];
  try {
    const res = await fetch(api("/api/ai/suggest-areas"), {
      method: "POST",
      headers: { ...(await authHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify({ ids: ids.slice(0, 50) }),
    });
    if (!res.ok) return; // Advisory: the task simply stays without an area.
    suggestions = ((await res.json()) as { suggestions?: typeof suggestions }).suggestions ?? [];
  } catch {
    return;
  }
  const byArea = new Map<string, { name: string; ids: string[] }>();
  for (const s of suggestions) {
    if (!s.area_id) continue;
    const group = byArea.get(s.area_id) ?? { name: s.area ?? "", ids: [] };
    group.ids.push(s.id);
    byArea.set(s.area_id, group);
  }
  const filed: string[] = [];
  for (const [areaId, group] of byArea) {
    const { data, error } = await db().from("items").update({ area_id: areaId }).in("id", group.ids).is("area_id", null).select("id");
    if (error) showError(error.message);
    filed.push(...(data ?? []).map((row: { id: string }) => row.id));
  }
  const workIds = suggestions.filter((s) => s.work).map((s) => s.id);
  if (workIds.length) {
    const { error } = await db().from("items").update({ work: true }).in("id", workIds);
    if (error) {
      showError(error.message);
      workIds.length = 0;
    }
  }
  if (!filed.length && !workIds.length) return;
  changed("items");
  const areaNames = [...byArea.values()].filter((g) => g.ids.some((id) => filed.includes(id))).map((g) => g.name);
  const { data: areas } = await db().from("areas").select("id, name, sort").order("sort");
  if (workIds.length) {
    const n = workIds.length;
    const personal = (patch: Partial<Item> = {}) => () => void mutate(db().from("items").update({ work: false, ...patch }).in("id", workIds), "items");
    notify({
      message: n === 1 ? "Helm put it with your Teamwork tasks" : `Helm put ${n} tasks with your Teamwork tasks`,
      choices: [{ label: "Not work", pick: personal() }, ...(areas ?? []).map((a: { id: string; name: string }) => ({ label: a.name, pick: personal({ area_id: a.id }) }))],
    });
    return;
  }
  const message = filed.length === 1 ? `Helm filed it under ${areaNames[0]}`
    : areaNames.length === 1 ? `Helm filed ${filed.length} tasks under ${areaNames[0]}` : `Helm filed ${filed.length} tasks into areas`;
  const moveTo = (area_id: string | null) => () => void mutate(db().from("items").update({ area_id }).in("id", filed), "items");
  notify({
    message,
    choices: [...(areas ?? []).map((a: { id: string; name: string }) => ({ label: a.name, pick: moveTo(a.id) })), { label: "No area", pick: moveTo(null) }],
  });
}

/** Insert tasks; any saved without an area is handed to Helm to file. Queues locally when offline. Returns false when an online write failed. */
export async function addTasks(rows: Partial<Item> | Partial<Item>[]): Promise<boolean> {
  if (isBrowserOffline()) {
    const list = Array.isArray(rows) ? rows : [rows];
    const nowIso = new Date().toISOString();
    const optimistic: Item[] = [];
    for (const row of list) {
      const tempId = `offline-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      offlineQueue.enqueueCreateItem(tempId, row as Record<string, unknown>);
      optimistic.push({
        id: tempId,
        title: String(row.title ?? ""),
        notes: row.notes ?? null,
        area_id: row.area_id ?? null,
        role_id: row.role_id ?? null,
        goal_id: row.goal_id ?? null,
        project_id: row.project_id ?? null,
        batch_id: row.batch_id ?? null,
        chunk: row.chunk ?? null,
        parent_id: row.parent_id ?? null,
        due_date: row.due_date ?? null,
        due_time: row.due_time ?? null,
        due_window: row.due_window ?? null,
        est_min: row.est_min ?? null,
        block_id: row.block_id ?? null,
        done_at: null,
        someday: Boolean(row.someday),
        maybe: Boolean(row.maybe),
        idea: Boolean(row.idea),
        must: Boolean(row.must),
        work: Boolean(row.work),
        repeat: row.repeat ?? "never",
        repeat_days: row.repeat_days ?? null,
        leverage: row.leverage ?? null,
        priority: row.priority ?? null,
        picked_for: row.picked_for ?? null,
        pick_rank: row.pick_rank ?? null,
        source: row.source ?? null,
        attachment_count: 0,
        created_at: nowIso,
      });
    }
    patchTableRows<Item>("items", (cur) => [...cur, ...optimistic]);
    return true;
  }

  const { data, error } = await db().from("items").insert(rows).select("id, area_id");
  if (error) {
    showError(error.message);
    return false;
  }
  changed("items");
  void fileAreas((data ?? []).filter((row: { area_id: string | null }) => !row.area_id).map((row: { id: string }) => row.id));
  return true;
}
