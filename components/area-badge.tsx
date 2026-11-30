"use client";

import { useEffect, useState } from "react";
import type { Area, AreaRole, Item } from "@/lib/types";
import { AreaIcon } from "@/lib/icons";
import { Segmented } from "./ui/segmented";

/** The one visual identity for an area: its icon, its color and its name. Used on rows, headings and pickers. */
export function AreaBadge({ area, size = "sm" }: { area: Area; size?: "sm" | "md" }) {
  return (
    // The icon carries the area's color; the name stays in text color so it is readable on every background.
    <span className={`inline-flex min-w-0 items-center gap-1 font-medium text-text ${size === "md" ? "text-sm" : "text-xs"}`}>
      <AreaIcon icon={area.icon} color={area.color} className={size === "md" ? "size-4 shrink-0" : "size-3.5 shrink-0"} />
      <span className="truncate">{area.name}</span>
    </span>
  );
}

/** Compact area tag for task rows: a soft pill tinted with the area's color, with the role when there is one
 *  ("Family · Dad"). Under an area heading the area is left out and only the role shows. */
export function AreaPill({ area, role, roleOnly, id }: { area: Area; role?: AreaRole; roleOnly?: boolean; id?: string }) {
  const text = roleOnly ? role?.name ?? "" : role ? `${area.name} · ${role.name}` : area.name;
  return (
    <span id={id} title={text}
      className="inline-flex max-w-[12rem] shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium leading-5 text-navy"
      style={{ backgroundColor: `color-mix(in srgb, var(--area-${area.color}) 16%, white)` }}>
      {role && <AreaIcon icon={role.icon} className="size-3 shrink-0" />}
      <span className="truncate">{text}</span>
    </span>
  );
}

export type AreaGroup = { key: string; area: Area | null; items: Item[] };

/** Splits items by area in the user's area order. Unassigned (or a deleted area) comes last. */
export function groupByArea(items: Item[], areas: Area[]): AreaGroup[] {
  const sorted = [...areas].sort((a, b) => a.sort - b.sort);
  const groups: AreaGroup[] = sorted.map((area) => ({ key: area.id, area, items: items.filter((item) => item.area_id === area.id) }));
  const known = new Set(sorted.map((area) => area.id));
  groups.push({ key: "unassigned", area: null, items: items.filter((item) => !item.area_id || !known.has(item.area_id)) });
  return groups.filter((group) => group.items.length > 0);
}

export type GroupMode = "flat" | "area";

/** Flat list or grouped by area, remembered per view on this device. */
export function useGroupMode(view: string): [GroupMode, (mode: GroupMode) => void] {
  const key = `helm:group:${view}`;
  const [mode, setMode] = useState<GroupMode>("flat");
  useEffect(() => {
    try {
      if (window.localStorage.getItem(key) === "area") setMode("area");
    } catch {
      // Storage can be unavailable (private mode); the flat list is the default.
    }
  }, [key]);
  return [mode, (next) => {
    setMode(next);
    try {
      window.localStorage.setItem(key, next);
    } catch {
      // Not remembered, but still applied for this visit.
    }
  }];
}

export function GroupToggle({ mode, onChange }: { mode: GroupMode; onChange: (mode: GroupMode) => void }) {
  return <Segmented label="Group tasks" value={mode} onChange={onChange} options={[["flat", "List"], ["area", "By area"]] as const} />;
}
