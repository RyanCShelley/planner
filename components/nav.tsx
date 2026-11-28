"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAreas } from "@/lib/data";
import { AreaIcon } from "@/lib/icons";

const ICON: Record<string, string> = {
  inbox: "M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z",
  actions: "M3 4h18v18H3zM16 2v4M8 2v4M3 10h18",
  bench: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6",
  projects: "M3 7h7l2 2h9v10H3z",
  review: "M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11",
};

export const NAV = [
  { href: "/inbox", label: "Inbox", icon: "inbox" },
  { href: "/actions", label: "Today", icon: "actions" },
  { href: "/bench", label: "Notes", icon: "bench" },
  { href: "/projects", label: "Projects", icon: "projects" },
  { href: "/review", label: "Weekly Review", short: "Review", icon: "review" },
];

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round">
      <path d={ICON[name]} />
    </svg>
  );
}

export function Sidebar() {
  const path = usePathname();
  return (
    <nav className="hidden w-60 shrink-0 flex-col gap-1 border-r border-[#16374E] bg-[#0B2436] p-3 text-white md:flex">
      {NAV.map((n) => {
        const active = path.startsWith(n.href) || (n.href === "/projects" && path.startsWith("/goals"));
        return (
          <Link
            key={n.href}
            href={n.href}
            className={`flex items-center gap-3 rounded-md border-l-2 px-3 py-2 text-sm transition ${
              active
                ? "border-[#B69B6C] bg-[#B69B6C]/20 font-semibold text-white"
                : "border-transparent text-[#E2ECEF] hover:bg-[#153447] hover:text-white"
            }`}
          >
            <span className={active ? "text-[#B69B6C]" : "text-[#BAC8CE]"}>
              <Icon name={n.icon} />
            </span>
            {n.label}
          </Link>
        );
      })}
      <AreaLinks path={path} />
    </nav>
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

      <Link
        href="/inbox"
        aria-label="Quick Capture"
        className="grid size-[54px] shrink-0 place-items-center rounded-full bg-[#0B2436] text-2xl font-normal text-white shadow-lg"
      >
        +
      </Link>
    </div>
  );
}

function AreaLinks({ path }: { path: string }) {
  const { areas } = useAreas();
  return (
    <div className="mt-6 flex flex-col gap-1 border-t border-[#16374E] pt-4">
      <div className="mb-1 flex items-center justify-between px-3">
        <Link href="/areas" className="text-[11px] font-semibold uppercase tracking-wider text-[#8FA6B2] hover:text-white">
          Areas &amp; Life Plan
        </Link>
        <Link
          href="/areas"
          title="Add Area"
          className="grid size-5 place-items-center rounded bg-white/10 text-xs text-white hover:bg-white/20"
        >
          +
        </Link>
      </div>
      {areas.map((a) => (
        <Link
          key={a.id}
          href={`/areas/${a.id}`}
          className={`flex items-center gap-3 rounded-md px-3 py-1.5 text-sm transition ${
            path === `/areas/${a.id}` ? "bg-[#153447] text-white" : "text-[#BAC8CE] hover:bg-[#153447] hover:text-white"
          }`}
        >
          <span className={a.color === "ink" ? "text-[#BAC8CE]" : ""}>
            <AreaIcon icon={a.icon} color={a.color === "ink" ? undefined : a.color} className="size-4" />
          </span>
          {a.name}
        </Link>
      ))}
    </div>
  );
}
