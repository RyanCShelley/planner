"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { db, mutate, openCapture, useAreaRoles, useAreas, useItems } from "@/lib/data";
import { today } from "@/lib/dates";
import { AreaIcon } from "@/lib/icons";
import { HelmMark, SidebarWaves, WaveDivider } from "./helm-mark";

const ICON: Record<string, string> = {
  inbox: "M3 13L6 5H18L21 13V20H3Z M3 13H8L10 16H14L16 13H21",
  actions: "M3 5h18v16H3z M7 2v6 M17 2v6 M3 11h18",
  bench: "M5 3h9l6 6v12H5z M14 3v6h6",
  projects: "M3 5h7l3 3h8v12H3z",
  review: "M12 4H4v17h17v-9 M8 12l4 4L22 5",
  areas: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M16 8l-2 6-6 2 2-6z",
};

export const NAV = [
  { href: "/inbox", label: "Inbox", icon: "inbox" },
  { href: "/actions", label: "Today", icon: "actions" },
  { href: "/bench", label: "Notes", icon: "bench" },
  { href: "/projects", label: "Projects", icon: "projects" },
  { href: "/review", label: "Weekly Review", short: "Review", icon: "review" },
  { href: "/areas", label: "Life Plan", icon: "areas" },
];

function Icon({ name, className = "size-[18px]" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinejoin="round" strokeLinecap="round">
      <path d={ICON[name]} />
    </svg>
  );
}

export function Sidebar() {
  const path = usePathname();
  const { items } = useItems();
  const t = today();

  const counts = useMemo(() => {
    const inbox = items.filter((i) => !i.done_at && !i.due_date && !i.block_id).length;
    const todayCount = items.filter((i) => !i.done_at && Boolean(i.due_date) && i.due_date! <= t).length;
    return { "/inbox": inbox, "/actions": todayCount } as Record<string, number>;
  }, [items, t]);

  return (
    <aside
      className="relative hidden w-[248px] shrink-0 flex-col overflow-hidden px-3.5 py-6 text-white md:sticky md:top-0 md:flex md:h-dvh"
      style={{ background: "linear-gradient(160deg, #123445, #0B2436)" }}
    >
      <div className="relative z-10 flex flex-1 flex-col overflow-y-auto pb-12">
        <Link href="/actions" className="flex h-[52px] items-center justify-center gap-2.5 text-white">
          <HelmMark className="h-11 w-16 text-white" />
          <span className="text-[30px] font-semibold tracking-[-1.2px]">Helm</span>
        </Link>
        <WaveDivider className="my-2 h-6 w-full" />

        <nav className="flex flex-col gap-1">
          {NAV.map((n) => {
            const active =
              n.href === "/areas"
                ? path === "/areas"
                : path.startsWith(n.href) || (n.href === "/projects" && path.startsWith("/goals"));
            const count = counts[n.href];
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`flex items-center gap-3 rounded-[9px] border-l-4 px-4 py-2.5 text-sm transition ${
                  active
                    ? "border-[#B69B6C] bg-[#F8F5EF] font-semibold text-[#0B2436]"
                    : "border-transparent font-medium text-[#EDF2F4] hover:bg-white/10"
                }`}
              >
                <Icon name={n.icon} />
                <span>{n.label}</span>
                {typeof count === "number" && count > 0 && (
                  <span className={`ml-auto text-xs font-semibold ${active ? "text-[#0B2436]" : "text-[#DCD5C3]"}`}>
                    {count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <AreaLinks path={path} />
      </div>
      <SidebarWaves />
    </aside>
  );
}

export function TabBar() {
  const path = usePathname();
  const { areas } = useAreas();
  const { items } = useItems();
  const [moreOpen, setMoreOpen] = useState(false);

  const inboxCount = useMemo(() => items.filter((i) => !i.done_at && !i.due_date && !i.block_id).length, [items]);
  const isMoreActive = path.startsWith("/review") || path.startsWith("/areas");

  return (
    <>
      {/* Mobile More Sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-[#0B2436]/35 md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-2xl bg-white px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4 shadow-2xl"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#DCD5C3]" />
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#64716D]">More</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="grid size-9 place-items-center rounded-full text-sm text-[#64716D] hover:bg-[#F3F6F5]"
              >
                ✕
              </button>
            </div>

            <div className="space-y-1">
              <Link
                href="/review"
                onClick={() => setMoreOpen(false)}
                className={`flex min-h-[46px] items-center gap-3 rounded-xl px-3.5 text-sm font-medium ${
                  path.startsWith("/review") ? "bg-[#EAF1EF] font-semibold text-[#0B2436]" : "text-[#252825] hover:bg-[#F8F8F6]"
                }`}
              >
                <Icon name="review" className="size-5" />
                <span>Weekly Review</span>
              </Link>
              <Link
                href="/areas"
                onClick={() => setMoreOpen(false)}
                className={`flex min-h-[46px] items-center gap-3 rounded-xl px-3.5 text-sm font-medium ${
                  path === "/areas" ? "bg-[#EAF1EF] font-semibold text-[#0B2436]" : "text-[#252825] hover:bg-[#F8F8F6]"
                }`}
              >
                <Icon name="areas" className="size-5" />
                <span>Life Plan &amp; Areas</span>
              </Link>
            </div>

            {areas.length > 0 && (
              <div className="mt-4 border-t border-[#E4E7E5] pt-4">
                <div className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#64716D]">
                  Areas &amp; Roles
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {areas.map((a) => (
                    <Link
                      key={a.id}
                      href={`/areas/${a.id}`}
                      onClick={() => setMoreOpen(false)}
                      className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-sm font-medium ${
                        path === `/areas/${a.id}`
                          ? "border-[#1F4D45] bg-[#EAF1EF] text-[#0B2436]"
                          : "border-[#E4E7E5] bg-[#FAFAF8] text-[#252825]"
                      }`}
                    >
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

      {/* Floating 56px Forest Green Capture FAB */}
      <button
        type="button"
        onClick={() => openCapture("text")}
        aria-label="Quick Capture"
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-40 grid size-14 place-items-center rounded-full bg-[#1F4D45] text-[28px] font-light leading-none text-white shadow-[0_8px_24px_rgba(11,36,54,0.28)] transition active:scale-95 md:hidden"
      >
        +
      </button>

      {/* Persistent 64px Bottom Navigation Bar with 5 Destinations */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E4E7E5] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="grid h-16 grid-cols-5 items-center px-1">
          {NAV.slice(0, 4).map((n) => {
            const active = path.startsWith(n.href) || (n.href === "/projects" && path.startsWith("/goals"));
            const badge = n.href === "/inbox" && inboxCount > 0 ? inboxCount : 0;
            return (
              <Link
                key={n.href}
                href={n.href}
                onClick={() => setMoreOpen(false)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition ${
                  active ? "text-[#0B2436]" : "text-[#64716D]"
                }`}
              >
                <span
                  className={`relative grid h-8 w-12 place-items-center rounded-full transition ${
                    active ? "bg-[#EAF1EF]" : ""
                  }`}
                >
                  <Icon name={n.icon} className="size-5" />
                  {badge > 0 && (
                    <span className="absolute right-1.5 top-0.5 grid min-w-[15px] place-items-center rounded-full bg-[#B69B6C] px-1 text-[9px] font-bold leading-[15px] text-[#0B2436]">
                      {badge > 9 ? "9+" : badge}
                    </span>
                  )}
                </span>
                <span className={`text-[11px] leading-tight ${active ? "font-semibold text-[#0B2436]" : "font-medium"}`}>
                  {n.label}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-label="More"
            aria-expanded={moreOpen}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition ${
              isMoreActive || moreOpen ? "text-[#0B2436]" : "text-[#64716D]"
            }`}
          >
            <span
              className={`grid h-8 w-12 place-items-center rounded-full transition ${
                isMoreActive || moreOpen ? "bg-[#EAF1EF]" : ""
              }`}
            >
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2}>
                <circle cx="5" cy="12" r="1.2" fill="currentColor" />
                <circle cx="12" cy="12" r="1.2" fill="currentColor" />
                <circle cx="19" cy="12" r="1.2" fill="currentColor" />
              </svg>
            </span>
            <span className={`text-[11px] leading-tight ${isMoreActive || moreOpen ? "font-semibold text-[#0B2436]" : "font-medium"}`}>
              More
            </span>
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
    <div className="mx-2 mt-6 border-t border-[#B69B6C]/45 pt-5">
      <div className="mb-4 flex items-center justify-between px-1">
        <Link href="/areas" className="text-[11px] font-semibold uppercase tracking-[1.5px] text-[#DCD5C3] hover:text-white">
          Areas &amp; Roles
        </Link>
        <Link
          href="/areas"
          title="Manage Areas"
          className="grid size-5 place-items-center rounded bg-white/10 text-xs text-white hover:bg-white/20"
        >
          +
        </Link>
      </div>
      <div className="flex flex-col gap-2">
        {areas.map((a) => {
          const areaRoles = roles.filter((r) => r.area_id === a.id);
          const isAdding = addingAreaId === a.id;
          const isOpen = openIds[a.id] ?? areaRoles.length > 0;
          return (
            <div key={a.id}>
              <div className="group flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-white/10">
                <Link
                  href={`/areas/${a.id}`}
                  className={`flex flex-1 items-center gap-2.5 text-sm font-medium ${
                    path === `/areas/${a.id}` ? "text-white" : "text-[#EDF2F4]"
                  }`}
                >
                  <span className={a.color === "ink" ? "text-[#DCD5C3]" : ""}>
                    <AreaIcon icon={a.icon} color={a.color === "ink" ? undefined : a.color} className="size-4" />
                  </span>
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
                    className="rounded px-1 text-xs text-[#DCD5C3] opacity-70 hover:bg-white/10 hover:text-white hover:opacity-100"
                  >
                    +
                  </button>
                  {areaRoles.length > 0 && (
                    <button
                      onClick={() => toggle(a.id)}
                      aria-label={`Toggle ${a.name} roles`}
                      className="px-1 text-xs text-[#DCD5C3] hover:text-white"
                    >
                      {isOpen ? "⌄" : "›"}
                    </button>
                  )}
                </div>
              </div>

              {(isOpen && areaRoles.length > 0) || isAdding ? (
                <div className="ml-6 mt-1 flex flex-col gap-1 border-l border-white/15 pl-2.5">
                  {isOpen &&
                    areaRoles.map((r) => (
                      <Link
                        key={r.id}
                        href={`/areas/${a.id}`}
                        className="truncate rounded py-0.5 text-[13px] text-[#D1DDE1] transition hover:text-white"
                      >
                        {r.name}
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
                        className="w-full rounded bg-white/10 px-2 py-1 text-xs text-white outline-none placeholder:text-white/50 focus:bg-white/15"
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
