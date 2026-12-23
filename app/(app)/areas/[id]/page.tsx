"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AreaIcon } from "@/lib/icons";
import { IconPicker } from "@/components/icon-picker";
import Link from "next/link";
import { db, mutate, useAreaRoles, useAreas } from "@/lib/data";
import { useDraft } from "@/lib/use-draft";
import { RoleChip, RoleIconPicker } from "@/components/role-ui";
import { AREA_COLORS, type Area } from "@/lib/types";
import { AreaFocusPanel } from "@/components/area-focus";
import { ChevronLeft } from "lucide-react";

export default function AreaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { areas, reload } = useAreas();
  const { roles } = useAreaRoles();
  const area = areas.find((a) => a.id === id);
  const areaRoles = roles.filter((r) => r.area_id === id);
  const { draft: name, setDraft: setName, field: nameField } = useDraft(area?.name ?? "");
  const [newRole, setNewRole] = useState("");
  const [picker, setPicker] = useState(false);
  const [pickingRole, setPickingRole] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [moveTo, setMoveTo] = useState<string>("");

  if (!area) return null;

  async function update(patch: Partial<Area>) {
    await mutate(db().from("areas").update(patch).eq("id", id));
    reload();
  }

  async function addRole(e: React.FormEvent) {
    e.preventDefault();
    const title = newRole.trim();
    if (!title) return;
    setNewRole("");
    await mutate(db().from("area_roles").insert({ area_id: id, name: title }));
  }

  async function removeRole(roleId: string) {
    await mutate(db().from("area_roles").delete().eq("id", roleId));
  }

  // Projects and goals must belong to an area, so everything moves before the area goes.
  async function remove() {
    if (!moveTo) return;
    const target = moveTo === "inbox" ? null : moveTo;
    const s = db();
    if (target) {
      await mutate(s.from("projects").update({ area_id: target }).eq("area_id", id));
      await mutate(s.from("goals").update({ area_id: target }).eq("area_id", id));
    }
    await mutate(s.from("items").update({ area_id: target }).eq("area_id", id));
    if (await mutate(s.from("areas").delete().eq("id", id))) router.push("/areas?tab=areas");
  }

  const others = areas.filter((a) => a.id !== id);

  const rolesCard = (
      <section aria-label="Roles" className="space-y-2.5 rounded-[var(--radius-card)] border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-navy">Roles</h2>
          <span className="text-xs text-muted">{areaRoles.length}</span>
        </div>
        {areaRoles.length === 0 && <p className="text-xs text-muted">The hats you wear in {area.name}.</p>}
        <div className="flex flex-wrap gap-2">
          {areaRoles.map((r) => (
            <RoleChip key={r.id} role={r} area={area} picking={pickingRole === r.id}
              onTogglePick={() => setPickingRole(pickingRole === r.id ? null : r.id)} onRemove={() => void removeRole(r.id)} />
          ))}
        </div>
        {(() => {
          const r = areaRoles.find((x) => x.id === pickingRole);
          return r ? <RoleIconPicker key={r.id} role={r} area={area} onDone={() => setPickingRole(null)} /> : null;
        })()}
        <form onSubmit={addRole} className="flex gap-2 pt-1">
          <input
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
            placeholder="Add a role…"
            aria-label="New role"
            className="min-w-0 flex-1 rounded-[var(--radius-control)] border border-line bg-white px-3 py-1.5 text-sm text-text outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={!newRole.trim()}
            className="rounded-[var(--radius-control)] bg-primary px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
          >
            + Add Role
          </button>
        </form>
      </section>
  );

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/areas?tab=areas" className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-navy">
        <ChevronLeft className="size-4" aria-hidden="true" />Life Plan
      </Link>
      <div className="flex items-center gap-3">
        <button
          onClick={() => setPicker(!picker)}
          aria-label="Change icon and color"
          className="grid size-11 place-items-center rounded-xl border border-line bg-surface"
        >
          <AreaIcon icon={area.icon} color={area.color} className="size-6" />
        </button>
        <input
          ref={(el) => { nameField.current = el; }}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== area.name && update({ name: name.trim() })}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          aria-label="Area name"
          className="flex-1 bg-transparent text-xl font-semibold tracking-tight outline-none"
        />
      </div>

      {picker && (
        <div className="space-y-4 rounded-xl border border-line bg-surface p-4">
          <div className="flex gap-2">
            {AREA_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => update({ color: c })}
                aria-label={c}
                className={`size-7 rounded-full border-2 ${area.color === c ? "border-text" : "border-transparent"}`}
                style={{ background: `var(--area-${c})` }}
              />
            ))}
          </div>
          <IconPicker value={area.icon} color={area.color} label={`Icons for ${area.name}`} onPick={(icon) => void update({ icon })} />
        </div>
      )}

      <AreaFocusPanel key={id} area={area} />
      {rolesCard}

      <div className="border-t border-line pt-6">
        {!removing ? (
          <button onClick={() => setRemoving(true)} className="text-sm text-muted/50 hover:text-area-coral">
            Remove this area…
          </button>
        ) : (
          <div className="space-y-3 text-sm">
            <p>Move its projects, goals and actions to:</p>
            <select value={moveTo} onChange={(e) => setMoveTo(e.target.value)} className="w-full rounded-lg border border-line bg-surface px-3 py-2">
              <option value="">Choose…</option>
              {others.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <button onClick={remove} disabled={!moveTo} className="rounded-lg bg-area-coral px-4 py-2 font-medium text-white disabled:opacity-30">
                Move and remove
              </button>
              <button onClick={() => setRemoving(false)} className="rounded-lg border border-line px-4 py-2">
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
