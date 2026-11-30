"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AreaIcon, ICON_CHOICES } from "@/lib/icons";
import { db, mutate, useAreaRoles, useAreas, useGoals, useItems, useProjects } from "@/lib/data";
import { GoalCard, ProjectCard } from "@/components/plan-ui";
import { AREA_COLORS, type Area, type Item } from "@/lib/types";
import { QuickAdd } from "@/components/quick-add";
import { ItemList } from "@/components/item-row";
import { ItemSheet } from "@/components/item-sheet";
import { AreaContext, AreaFocusPanel } from "@/components/area-focus";
import { weekStart, today } from "@/lib/dates";
import { CheckCircle2 } from "lucide-react";

export default function AreaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { areas, reload } = useAreas();
  const { roles } = useAreaRoles();
  const { items: allItems } = useItems({ areaId: id, open: false });
  const items = allItems.filter((i) => !i.done_at);
  const { projects } = useProjects();
  const { goals } = useGoals();
  const area = areas.find((a) => a.id === id);
  const areaRoles = roles.filter((r) => r.area_id === id);
  const [name, setName] = useState("");
  const [newRole, setNewRole] = useState("");
  const [picker, setPicker] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [moveTo, setMoveTo] = useState<string>("");
  const [open, setOpen] = useState<Item | null>(null);

  useEffect(() => setName(area?.name ?? ""), [area?.name]);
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
    if (await mutate(s.from("areas").delete().eq("id", id))) router.push("/areas");
  }

  const others = areas.filter((a) => a.id !== id);
  const t = today();
  const since = new Date(`${weekStart()}T00:00:00`).getTime();
  const doneItems = allItems.filter((i) => i.done_at).sort((x, y) => y.done_at!.localeCompare(x.done_at!));
  const doneThisWeek = doneItems.filter((i) => Date.parse(i.done_at!) >= since).length;
  const overdue = items.filter((i) => i.due_date && i.due_date < t).length;

  const rolesCard = (
      <section aria-label="Roles" className="space-y-2.5 rounded-[var(--radius-card)] border border-line bg-surface p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-navy">Roles</h2>
          <span className="text-xs text-muted">{areaRoles.length}</span>
        </div>
        {areaRoles.length === 0 && <p className="text-xs text-muted">The hats you wear in {area.name}.</p>}
        <div className="flex flex-wrap gap-2">
          {areaRoles.map((r) => (
            <span
              key={r.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 text-sm font-medium text-navy"
            >
              {r.name}
              <button
                type="button"
                onClick={() => removeRole(r.id)}
                aria-label={`Remove ${r.name}`}
                className="text-xs text-muted hover:text-danger"
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <form onSubmit={addRole} className="flex gap-2 pt-1">
          <input
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
            placeholder="Add a role…"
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
    <div className="max-w-6xl space-y-6">
      <div className="flex items-center gap-3">
        <button
          onClick={() => setPicker(!picker)}
          aria-label="Change icon and color"
          className="grid size-11 place-items-center rounded-xl border border-line bg-surface"
        >
          <AreaIcon icon={area.icon} color={area.color} className="size-6" />
        </button>
        <input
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
          <div className="grid grid-cols-9 gap-1">
            {ICON_CHOICES.map((k) => (
              <button
                key={k}
                onClick={() => update({ icon: k })}
                aria-label={k}
                className={`grid aspect-square place-items-center rounded-lg ${area.icon === k ? "bg-bg" : "hover:bg-bg/60"}`}
              >
                <AreaIcon icon={k} color={area.color} />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-6">
      <AreaFocusPanel key={id} area={area} showContext={false} />

      {(() => {
        const ps = projects.filter((p) => p.area_id === id && p.status !== "done");
        const gs = goals.filter((g) => g.area_id === id && !g.project_id && g.status === "active");
        if (!ps.length && !gs.length) return null;
        return (
          <section className="space-y-2">
            <h2 className="text-sm font-medium text-muted/70">Projects and goals</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {ps.map((p) => (
                <ProjectCard key={p.id} project={p} area={area} goals={goals} />
              ))}
              {gs.map((g) => (
                <GoalCard key={g.id} goal={g} area={area} items={items} />
              ))}
            </div>
          </section>
        );
      })()}

      <section className="space-y-2">
        <h2 className="text-sm font-medium text-muted/70">Everything else</h2>
        <QuickAdd areaId={id} />
        <ItemList items={items.filter((i) => !i.goal_id)} areas={areas} onOpen={setOpen} empty="No open actions in this area." />
      </section>

      </div>

      <aside aria-label={`${area.name} overview`} className="space-y-4 lg:sticky lg:top-4">
        <section aria-label="This week" className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-navy">This week</h2>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-[var(--radius-control)] bg-surface-muted px-2 py-2.5">
              <dd className="text-xl font-semibold text-navy">{items.length}</dd>
              <dt className="text-[11px] text-muted">Open</dt>
            </div>
            <div className="rounded-[var(--radius-control)] bg-success-bg px-2 py-2.5">
              <dd className="text-xl font-semibold text-success">{doneThisWeek}</dd>
              <dt className="text-[11px] text-muted">Done</dt>
            </div>
            <div className={`rounded-[var(--radius-control)] px-2 py-2.5 ${overdue ? "bg-danger-bg" : "bg-surface-muted"}`}>
              <dd className={`text-xl font-semibold ${overdue ? "text-danger" : "text-navy"}`}>{overdue}</dd>
              <dt className="text-[11px] text-muted">Overdue</dt>
            </div>
          </dl>
          {doneItems.length > 0 && (
            <div className="mt-4 space-y-1.5 border-t border-line pt-3">
              <h3 className="text-xs font-medium text-muted">Recently done</h3>
              <ul className="space-y-1">
                {doneItems.slice(0, 5).map((i) => (
                  <li key={i.id} className="flex items-center gap-2 text-[13px] text-text">
                    <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden="true" />
                    <span className="truncate">{i.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
        {rolesCard}
        <AreaContext area={area} />
      </aside>
      </div>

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

      <ItemSheet item={open} areas={areas} onClose={() => setOpen(null)} />
    </div>
  );
}
