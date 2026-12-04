"use client";

import { changed, db, mutate, showError } from "./data";
import { authHeaders } from "./integrations";
import { notify } from "./task-moves";
import type { Item } from "./types";

/**
 * Tasks saved without an area get one from Helm right away (one small AI call); the toast's Change button
 * moves them to another area (or none).
 * Only tasks still without an area are touched, so a choice made in the meantime wins.
 */
export async function fileAreas(ids: string[]): Promise<void> {
  if (!ids.length) return;
  let suggestions: { id: string; area_id: string; area: string }[] = [];
  try {
    const res = await fetch("/api/ai/suggest-areas", {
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
    const group = byArea.get(s.area_id) ?? { name: s.area, ids: [] };
    group.ids.push(s.id);
    byArea.set(s.area_id, group);
  }
  const filed: string[] = [];
  for (const [areaId, group] of byArea) {
    const { data, error } = await db().from("items").update({ area_id: areaId }).in("id", group.ids).is("area_id", null).select("id");
    if (error) showError(error.message);
    filed.push(...(data ?? []).map((row: { id: string }) => row.id));
  }
  if (!filed.length) return;
  changed();
  const areaNames = [...byArea.values()].filter((g) => g.ids.some((id) => filed.includes(id))).map((g) => g.name);
  const message = filed.length === 1 ? `Helm filed it under ${areaNames[0]}`
    : areaNames.length === 1 ? `Helm filed ${filed.length} tasks under ${areaNames[0]}` : `Helm filed ${filed.length} tasks into areas`;
  const { data: areas } = await db().from("areas").select("id, name, sort").order("sort");
  const moveTo = (area_id: string | null) => () => void mutate(db().from("items").update({ area_id }).in("id", filed));
  notify({
    message,
    choices: [...(areas ?? []).map((a: { id: string; name: string }) => ({ label: a.name, pick: moveTo(a.id) })), { label: "No area", pick: moveTo(null) }],
  });
}

/** Insert tasks; any saved without an area is handed to Helm to file. Returns false when the write failed. */
export async function addTasks(rows: Partial<Item> | Partial<Item>[]): Promise<boolean> {
  const { data, error } = await db().from("items").insert(rows).select("id, area_id");
  if (error) {
    showError(error.message);
    return false;
  }
  changed();
  void fileAreas((data ?? []).filter((row: { area_id: string | null }) => !row.area_id).map((row: { id: string }) => row.id));
  return true;
}
