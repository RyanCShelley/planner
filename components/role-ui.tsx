"use client";

// Roles: the hats Ryan wears within an area (Dad, Husband, Elder…). Each has an icon or emoji from the shared picker.
import { db, mutate, useAreaRoles } from "@/lib/data";
import { AreaIcon } from "@/lib/icons";
import { IconPicker } from "@/components/icon-picker";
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
export function RoleChip({ role, area, picking, onTogglePick, onRemove }: {
  role: AreaRole;
  area: Area;
  picking: boolean;
  onTogglePick: () => void;
  onRemove: () => void;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border bg-white py-1 pl-1.5 pr-3 text-sm font-medium text-navy ${picking ? "border-primary" : "border-line"}`}>
      <button type="button" onClick={onTogglePick} aria-expanded={picking} aria-label={`Icon for ${role.name}`}
        className="grid size-6 place-items-center rounded-full hover:bg-surface-muted">
        <AreaIcon icon={role.icon} color={area.color} className="size-4" />
      </button>
      {role.name}
      <button type="button" onClick={onRemove} aria-label={`Remove ${role.name}`} className="text-xs text-muted hover:text-danger">×</button>
    </span>
  );
}

/** The icon picker for one role, shown under the role chips. */
export function RoleIconPicker({ role, area, onDone }: { role: AreaRole; area: Area; onDone: () => void }) {
  return (
    <div className="rounded-xl border border-line bg-surface-muted/30 p-2.5">
      <IconPicker value={role.icon} color={area.color} label={`Icons for ${role.name}`}
        onPick={async (icon) => { if (await mutate(db().from("area_roles").update({ icon }).eq("id", role.id))) onDone(); }} />
    </div>
  );
}
