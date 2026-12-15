"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useMemo, useState } from "react";
import { BarChart3, NotebookPen, ListChecks, ChevronDown, ChevronRight, Compass, Flame, FolderKanban, MoreHorizontal, PartyPopper, Plus, Settings, ShipWheel, X, type LucideIcon } from "lucide-react";
import { db, mutate, openCapture, useAreaRoles, useAreas, useItems } from "@/lib/data";
import { today } from "@/lib/dates";
import { moveTask, onDay, useTaskDrop } from "@/lib/task-moves";
import type { Item } from "@/lib/types";
import { AreaIcon } from "@/lib/icons";
import { HelmLockup } from "./brand/helm-logo";

type NavItem = { href: string; label: string; icon: LucideIcon };

// Ryan, 2026-12-15: Helm (the hub) replaces the Inbox; Tasks is task management; no calendar.
export const NAV: NavItem[] = [
  { href: "/helm", label: "Helm", icon: ShipWheel },
  { href: "/actions", label: "Tasks", icon: ListChecks },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/review", label: "Weekly Review", icon: BarChart3 },
  { href: "/areas", label: "Life Plan", icon: Compass },
  { href: "/disciplines", label: "Disciplines", icon: Flame },
  { href: "/celebrate", label: "Celebrate", icon: PartyPopper },
  { href: "/notebooks", label: "Notebooks", icon: NotebookPen },
  { href: "/settings", label: "Settings", icon: Settings },
];
const SECOND = "/areas"; // a divider sits above Life Plan

function isActive(path: string, href: string) {
  if (href === "/areas") return path === "/areas";
  return path.startsWith(href) || (href === "/projects" && (path.startsWith("/goals") || path.startsWith("/roles")));
}

function useCounts() {
  const { items } = useItems();
  const t = today();
  return useMemo(() => ({
    "/actions": items.filter((i) => !i.done_at && Boolean(i.due_date) && i.due_date! <= t).length,
  }) as Record<string, number>, [items, t]);
}

export function Sidebar() {
  const path = usePathname();
  const counts = useCounts();

  return (
    <aside className="hidden w-[248px] shrink-0 flex-col border-r border-line bg-white md:sticky md:top-0 md:flex md:h-dvh">
      <div className="flex h-16 items-center px-5">
        <Link href="/helm" aria-label="Helm" className="text-[18px]">
          <HelmLockup className="h-8" />
        </Link>
      </div>

      <div className="flex flex-1 flex-col overflow-y-auto px-3 pb-6">
        <nav aria-label="Primary" className="flex flex-col gap-0.5">
          {NAV.map((n) => {
            const active = isActive(path, n.href);
            const count = counts[n.href];
            const Icon = n.icon;
            const drop = n.href === "/actions" ? { patch: onDay(today()), label: "Today" } : null;
            return (
              <Fragment key={n.href}>
              {n.href === SECOND && <div className="mx-3 my-2 border-t border-line" aria-hidden="true" />}
              <DropTarget onDrop={drop ? (item) => void moveTask(item, drop.patch, `Moved to ${drop.label}`) : undefined}>
              <Link href={n.href} aria-current={active ? "page" : undefined}
                className={`group flex h-10 items-center gap-3 rounded-[var(--radius-control)] px-3 text-sm transition-colors ${
                  active ? "bg-primary-soft font-semibold text-primary-hover" : "font-medium text-navy hover:bg-surface-muted"
                }`}>
                <Icon className={`size-[18px] shrink-0 ${active ? "text-primary" : "text-muted group-hover:text-navy"}`} strokeWidth={2} aria-hidden="true" />
                <span>{n.label}</span>
                {typeof count === "number" && count > 0 && (
                  <span className={`ml-auto min-w-6 rounded-full px-1.5 text-center text-xs font-semibold leading-5 ${active ? "bg-white text-primary-hover" : "bg-surface-muted text-muted"}`}>
                    {count}
                  </span>
                )}
              </Link>
              </DropTarget>
              </Fragment>
            );
          })}
        </nav>

        <AreaLinks path={path} />
      </div>
    </aside>
  );
}

/** Mobile: Helm, Tasks, a raised Capture button in the middle, Projects, More. */
export function TabBar() {
  const path = usePathname();
  const { areas } = useAreas();
  const counts = useCounts();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreItems = NAV.filter((n) => ["/review", "/areas", "/disciplines", "/celebrate", "/notebooks", "/settings"].includes(n.href));
  const isMoreActive = moreItems.some((n) => isActive(path, n.href)) || path.startsWith("/areas/");
  const tabs = NAV.filter((n) => ["/helm", "/actions", "/projects"].includes(n.href));

  const tab = (n: NavItem) => {
    const active = isActive(path, n.href);
    const Icon = n.icon;
    const badge = counts[n.href] ?? 0;
    return (
      <Link key={n.href} href={n.href} onClick={() => setMoreOpen(false)} aria-current={active ? "page" : undefined}
        className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 ${active ? "text-primary" : "text-muted"}`}>
        <span className="relative">
          <Icon className="size-6" strokeWidth={2} aria-hidden="true" />
          {badge > 0 && (
            <span className="absolute -right-2.5 -top-1.5 grid min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-[18px] text-white">
              {badge > 99 ? "99+" : badge}
            </span>
          )}
        </span>
        <span className={`text-[11px] leading-tight ${active ? "font-semibold" : "font-medium"}`}>{n.label}</span>
      </Link>
    );
  };

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-[var(--navy)]/40 md:hidden" onClick={() => setMoreOpen(false)}>
          <div role="dialog" aria-label="More" onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-[var(--radius-panel)] bg-white px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-navy">More</span>
              <button type="button" onClick={() => setMoreOpen(false)} aria-label="Close menu"
                className="grid size-11 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-surface-muted">
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-1">
              {moreItems.map((n) => {
                const active = isActive(path, n.href);
                const Icon = n.icon;
                return (
                  <Link key={n.href} href={n.href} onClick={() => setMoreOpen(false)} aria-current={active ? "page" : undefined}
                    className={`flex min-h-12 items-center gap-3 rounded-[var(--radius-control)] px-3 text-[15px] ${active ? "bg-primary-soft font-semibold text-primary-hover" : "font-medium text-navy hover:bg-surface-muted"}`}>
                    <Icon className={`size-5 ${active ? "text-primary" : "text-muted"}`} aria-hidden="true" />
                    <span>{n.href === "/areas" ? "Life Plan & Areas" : n.label}</span>
                  </Link>
                );
              })}
            </div>
            {areas.length > 0 && (
              <div className="mt-3 border-t border-line pt-3">
                <div className="mb-2 px-1 text-xs font-medium text-muted">Areas</div>
                <div className="grid grid-cols-2 gap-2">
                  {areas.map((a) => (
                    <Link key={a.id} href={`/areas/${a.id}`} onClick={() => setMoreOpen(false)}
                      className={`flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border px-3 text-sm font-medium ${
                        path === `/areas/${a.id}` ? "border-primary bg-primary-soft text-navy" : "border-line bg-white text-navy"
                      }`}>
                      <AreaIcon icon={a.icon} color={a.color} className="size-4 shrink-0" />
                      <span className="truncate">{a.name}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="grid h-16 grid-cols-5 items-center px-1">
          {tab(tabs[0])}
          {tab(tabs[1])}
          <div className="grid place-items-center">
            <button type="button" onClick={() => openCapture("text")} aria-label="Quick Capture"
              className="-mt-6 grid size-14 place-items-center rounded-full bg-primary text-white shadow-[0_6px_18px_rgba(36,116,198,0.35)] ring-4 ring-white transition active:scale-95">
              <Plus className="size-7" strokeWidth={2.25} aria-hidden="true" />
            </button>
          </div>
          {tab(tabs[2])}
          <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-label="More" aria-expanded={moreOpen}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 ${isMoreActive || moreOpen ? "text-primary" : "text-muted"}`}>
            <MoreHorizontal className="size-6" strokeWidth={2} aria-hidden="true" />
            <span className={`text-[11px] leading-tight ${isMoreActive || moreOpen ? "font-semibold" : "font-medium"}`}>More</span>
          </button>
        </div>
      </nav>
    </>
  );
}

function AreaLinks({ path }: { path: string }) {
  const { areas } = useAreas();
  const { roles } = useAreaRoles();
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const [addingAreaId, setAddingAreaId] = useState<string | null>(null);
  const [newRoleName, setNewRoleName] = useState("");

  function toggle(id: string) {
    setOpenIds((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  }

  async function saveSubRole(e: React.FormEvent, areaId: string) {
    e.preventDefault();
    const name = newRoleName.trim();
    if (!name) return;
    setNewRoleName("");
    setAddingAreaId(null);
    setOpenIds((prev) => ({ ...prev, [areaId]: true }));
    await mutate(db().from("area_roles").insert({ area_id: areaId, name }));
  }

  return (
    <div className="mt-6 border-t border-line pt-4">
      <div className="mb-2 flex items-center justify-between px-3">
        <Link href="/areas" className="text-xs font-medium text-muted hover:text-navy">
          Areas
        </Link>
        <Link
          href="/areas"
          title="Manage Areas"
          aria-label="Manage areas"
          className="grid size-7 place-items-center rounded-md text-muted hover:bg-surface-muted hover:text-navy"
        >
          <Plus className="size-4" aria-hidden="true" />
        </Link>
      </div>
      <div className="flex flex-col gap-0.5">
        {areas.map((a) => {
          const areaRoles = roles.filter((r) => r.area_id === a.id);
          const isAdding = addingAreaId === a.id;
          const isOpen = openIds[a.id] ?? areaRoles.length > 0;
          return (
            <div key={a.id}>
              <DropTarget onDrop={(item) => void moveTask(item, { area_id: a.id }, `Moved to ${a.name}`)}>
              <div className={`group flex h-9 items-center justify-between rounded-[var(--radius-control)] px-3 ${path === `/areas/${a.id}` ? "bg-primary-soft" : "hover:bg-surface-muted"}`}>
                <Link
                  href={`/areas/${a.id}`}
                  className={`flex flex-1 items-center gap-2.5 text-sm font-medium ${
                    path === `/areas/${a.id}` ? "text-primary-hover" : "text-navy"
                  }`}
                >
                  <AreaIcon icon={a.icon} color={a.color} className="size-4 shrink-0" />
                  {a.name}
                </Link>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      setAddingAreaId(isAdding ? null : a.id);
                      setNewRoleName("");
                      setOpenIds((prev) => ({ ...prev, [a.id]: true }));
                    }}
                    title={`Add role under ${a.name}`}
                    className="grid size-6 place-items-center rounded text-muted opacity-0 hover:bg-white hover:text-navy focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                  </button>
                  {areaRoles.length > 0 && (
                    <button
                      onClick={() => toggle(a.id)}
                      aria-label={`Toggle ${a.name} roles`}
                      className="grid size-6 place-items-center rounded text-muted hover:text-navy"
                    >
                      {isOpen ? <ChevronDown className="size-3.5" aria-hidden="true" /> : <ChevronRight className="size-3.5" aria-hidden="true" />}
                    </button>
                  )}
                </div>
              </div>
              </DropTarget>

              {(isOpen && areaRoles.length > 0) || isAdding ? (
                <div className="mb-1 ml-5 mt-0.5 flex flex-col gap-0.5 border-l border-line pl-3">
                  {isOpen &&
                    areaRoles.map((r) => (
                      <Link
                        key={r.id}
                        href={`/areas/${a.id}`}
                        className="flex min-w-0 items-center gap-1.5 rounded py-1 text-[13px] text-muted transition hover:text-navy"
                      >
                        <AreaIcon icon={r.icon} color={a.color} className="size-3.5 shrink-0" />
                        <span className="truncate">{r.name}</span>
                      </Link>
                    ))}
                  {isAdding && (
                    <form onSubmit={(e) => saveSubRole(e, a.id)} className="mt-1 flex items-center gap-1">
                      <input
                        value={newRoleName}
                        onChange={(e) => setNewRoleName(e.target.value)}
                        onKeyDown={(e) => e.key === "Escape" && setAddingAreaId(null)}
                        placeholder="Role name…"
                        autoFocus
                        className="w-full rounded-md border border-line bg-white px-2 py-1 text-xs text-navy outline-none placeholder:text-muted focus:border-primary"
                      />
                    </form>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Wraps a sidebar link so a task dragged onto it (Mac) is moved there. */
function DropTarget({ onDrop, children }: { onDrop?: (item: Item) => void; children: React.ReactNode }) {
  const { props } = useTaskDrop((item) => onDrop?.(item));
  if (!onDrop) return <>{children}</>;
  return <div {...props} className="rounded-[var(--radius-control)] data-[drop-over]:ring-2 data-[drop-over]:ring-primary data-[drop-over]:bg-primary-soft">{children}</div>;
}
