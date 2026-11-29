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

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinejoin="round" strokeLinecap="round">
      <path d={ICON[name]} />
    </svg>
  );
}

export function Sidebar() {
  const path = usePathname();
  const { items } = useItems();
  const t = today();

  const counts = useMemo(() => {
    const inbox = items.filter((i) => !i.done_at && !i.area_id).length;
    const todayCount = items.filter((i) => !i.done_at && (!i.due_date || i.due_date <= t)).length;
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
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <div className="fixed inset-x-3.5 bottom-4 z-40 flex items-center gap-2.5 md:hidden">
      {moreOpen && (
        <div className="fixed bottom-20 right-16 z-50 flex min-w-40 flex-col gap-1 rounded-xl border border-line bg-white p-1.5 shadow-xl">
          <Link
            href="/review"
            onClick={() => setMoreOpen(false)}
            className="rounded-lg px-3 py-2 text-sm font-medium text-heading hover:bg-surface"
          >
            Weekly Review
          </Link>
          <Link
            href="/areas"
            onClick={() => setMoreOpen(false)}
            className="rounded-lg px-3 py-2 text-sm font-medium text-heading hover:bg-surface"
          >
            Life Plan &amp; Areas
          </Link>
        </div>
      )}

      <nav className="flex h-[54px] flex-1 items-center justify-around rounded-full border border-line bg-white/95 px-2 shadow-lg backdrop-blur">
        {NAV.slice(0, 4).map((n) => {
          const active = path.startsWith(n.href) || (n.href === "/projects" && path.startsWith("/goals"));
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-label={n.label}
              className={`grid size-11 place-items-center rounded-full transition ${
                active ? "bg-[#EAF1EF] text-[#0B2436]" : "text-muted"
              }`}
            >
              <Icon name={n.icon} />
            </Link>
          );
        })}
        <button
          onClick={() => setMoreOpen((v) => !v)}
          aria-label="More"
          className="grid size-11 place-items-center rounded-full text-muted"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2}>
            <circle cx="5" cy="12" r="1" />
            <circle cx="12" cy="12" r="1" />
            <circle cx="19" cy="12" r="1" />
          </svg>
        </button>
      </nav>

      <button
        type="button"
        onClick={() => openCapture("text")}
        aria-label="Quick Capture"
        className="grid size-[54px] shrink-0 place-items-center rounded-full bg-[#0B2436] text-2xl font-normal text-white shadow-lg"
      >
        +
      </button>
    </div>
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
