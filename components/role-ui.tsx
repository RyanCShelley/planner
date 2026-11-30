"use client";

// Roles: the hats Ryan wears within an area (Dad, Husband, Elder…). Each has an icon from the area icon set.
import { useState } from "react";
import { db, mutate, useAreaRoles } from "@/lib/data";
import { AreaIcon, ICON_CHOICES } from "@/lib/icons";
import type { Area, AreaRole } from "@/lib/types";

/** Picks a role from one area's roles. Renders nothing when the area has none. */
export function RoleSelect({ areaId, value, onChange, className }: {
  areaId: string | null;
  value: string | null;
  onChange: (roleId: string | null) => void;
  className?: string;
}) {
  const { roles } = useAreaRoles();
  const options = roles.filter((r) => r.area_id === areaId);
  if (!options.length) return null;
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} aria-label="Role" className={className}>
      <option value="">No role</option>
      {options.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
    </select>
  );
}

/** A role's chip on the area page: its icon (tap to change) and name. */
export function RoleChip({ role, area, onRemove }: { role: AreaRole; area: Area; onRemove: () => void }) {
  const [picking, setPicking] = useState(false);
  return (
    <span className="relative inline-flex items-center gap-1.5 rounded-full border border-line bg-white py-1 pl-1.5 pr-3 text-sm font-medium text-navy">
      <button type="button" onClick={() => setPicking(!picking)} aria-expanded={picking} aria-label={`Icon for ${role.name}`}
        className="grid size-6 place-items-center rounded-full hover:bg-surface-muted">
        <AreaIcon icon={role.icon} color={area.color} className="size-4" />
      </button>
      {role.name}
      <button type="button" onClick={onRemove} aria-label={`Remove ${role.name}`} className="text-xs text-muted hover:text-danger">×</button>
      {picking && (
        <span role="group" aria-label={`Icons for ${role.name}`}
          className="absolute left-0 top-full z-20 mt-1 grid w-64 grid-cols-6 gap-1 rounded-xl border border-line bg-white p-2 shadow-lg">
          {ICON_CHOICES.map((k) => (
            <button key={k} type="button" aria-label={k} aria-pressed={role.icon === k}
              onClick={async () => { if (await mutate(db().from("area_roles").update({ icon: k }).eq("id", role.id))) setPicking(false); }}
              className={`grid aspect-square place-items-center rounded-lg ${role.icon === k ? "bg-surface-muted" : "hover:bg-surface-muted/60"}`}>
              <AreaIcon icon={k} color={area.color} className="size-5" />
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
