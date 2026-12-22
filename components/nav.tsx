"use client";

// The menu (Ryan's design, 2026-12-22). iPhone: a drawer behind the menu button. iPad: a narrow rail with icons and
// names, and More opens the drawer. Mac: the full sidebar in two sections.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, CalendarCheck2, CalendarDays, Compass, Flame, FolderKanban, ListChecks, Menu, MessageSquare, MoreHorizontal, NotebookPen, PartyPopper, Settings, X, type LucideIcon } from "lucide-react";
import { openAskHelm, useItems } from "@/lib/data";
import { today } from "@/lib/dates";
import { moveTask, onDay, useTaskDrop } from "@/lib/task-moves";
import { withoutNested } from "@/lib/tasks-view";
import type { Item } from "@/lib/types";
import { HelmCompass, HelmWordmark } from "./brand/helm-compass";

type Icon = LucideIcon | typeof HelmCompass;
/** An entry with no `href` opens the Ask Helm chat. */
type NavItem = { href?: string; label: string; short?: string; icon: Icon };

const TODAY: NavItem = { href: "/helm", label: "Today", icon: CalendarCheck2 };
const ASK: NavItem = { label: "Ask Helm", short: "Helm", icon: HelmCompass };
const EVENTS: NavItem = { href: "/events", label: "Events", icon: CalendarDays };
const TASKS: NavItem = { href: "/actions", label: "Tasks", icon: ListChecks };
const DISCUSS: NavItem = { href: "/discuss", label: "Discuss", icon: MessageSquare };
const PROJECTS: NavItem = { href: "/projects", label: "Projects", icon: FolderKanban };
const LIFE_PLAN: NavItem = { href: "/areas", label: "Life plan", icon: Compass };
const NOTEBOOKS: NavItem = { href: "/notebooks", label: "Notebooks", icon: NotebookPen };
const REVIEW: NavItem = { href: "/review", label: "Weekly review", icon: BarChart3 };
const DISCIPLINES: NavItem = { href: "/disciplines", label: "Disciplines", icon: Flame };
const CELEBRATE: NavItem = { href: "/celebrate", label: "Celebrate", icon: PartyPopper };
const SETTINGS: NavItem = { href: "/settings", label: "Settings", icon: Settings };

const SECTIONS: { name: string; items: NavItem[] }[] = [
  { name: "Workspace", items: [TODAY, ASK, EVENTS, TASKS, DISCUSS, PROJECTS] },
  { name: "Reflection", items: [LIFE_PLAN, NOTEBOOKS, REVIEW, DISCIPLINES, CELEBRATE] },
];
const RAIL = [TODAY, ASK, TASKS, PROJECTS, DISCIPLINES, CELEBRATE];

const OPEN_MENU = "helm:open-menu";

function isActive(path: string, href?: string) {
  if (!href) return false;
  if (href === "/projects" && (path.startsWith("/goals") || path.startsWith("/roles"))) return true;
  return path.startsWith(href);
}

/** Open tasks due today or earlier, shown beside Tasks. */
function useDueCount() {
  const { items } = useItems();
  const t = today();
  return useMemo(() => withoutNested(items.filter((i) => !i.done_at && Boolean(i.due_date) && i.due_date! <= t)).length, [items, t]);
}

/** Tasks dragged onto Tasks in the sidebar or rail move to today. */
const dropOn = (n: NavItem) => (n === TASKS ? (item: Item) => void moveTask(item, onDay(today()), "Moved to Today") : undefined);

function Row({ n, path, count, onPick, tall }: { n: NavItem; path: string; count?: number; onPick?: () => void; tall?: boolean }) {
  const active = isActive(path, n.href);
  const cls = `group flex w-full items-center gap-3 rounded-xl px-3 text-left transition-colors ${tall ? "min-h-12 text-[15px]" : "h-10 text-sm"} ${
    active ? "bg-primary-soft font-semibold text-primary" : "font-medium text-navy hover:bg-surface-muted"}`;
  const inside = (
    <>
      <n.icon className={`size-[18px] shrink-0 ${active ? "text-primary" : "text-muted group-hover:text-navy"}`} aria-hidden="true" />
      <span>{n.label}</span>
      {!!count && <span className={`ml-auto min-w-6 rounded-full px-1.5 text-center text-xs font-semibold leading-5 ${active ? "bg-white text-primary" : "bg-surface-muted text-muted"}`}>{count}</span>}
    </>
  );
  return n.href
    ? <Link href={n.href} onClick={onPick} aria-current={active ? "page" : undefined} className={cls}>{inside}</Link>
    : <button type="button" onClick={() => { onPick?.(); openAskHelm(); }} className={cls}>{inside}</button>;
}

function Sections({ onPick, tall, drop, due }: { onPick?: () => void; tall?: boolean; drop?: boolean; due: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Primary" className="space-y-5">
      {SECTIONS.map((s) => (
        <div key={s.name}>
          <p className="mb-1 px-3 text-[10px] font-bold uppercase tracking-[0.08em] text-muted">{s.name}</p>
          <ul className="space-y-0.5">
            {s.items.map((n) => (
              <li key={n.label}>
                <DropTarget onDrop={drop ? dropOn(n) : undefined}><Row n={n} path={path} count={n === TASKS ? due : undefined} onPick={onPick} tall={tall} /></DropTarget>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar() {
  const path = usePathname();
  const due = useDueCount();
  const rail = "flex w-16 flex-col items-center justify-center gap-1 rounded-xl py-2 text-[10px]";
  const tone = (active: boolean) => (active ? "bg-primary-soft font-semibold text-primary" : "font-medium text-muted hover:bg-surface-muted hover:text-navy");
  return (
    <>
      {/* Mac */}
      <aside className="hidden w-[217px] shrink-0 flex-col border-r border-line bg-white xl:sticky xl:top-0 xl:flex xl:h-dvh">
        <Link href="/helm" aria-label="Helm home" className="flex h-[72px] shrink-0 items-center px-5"><HelmWordmark /></Link>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4"><Sections due={due} drop /></div>
        <div className="shrink-0 border-t border-line p-3"><Row n={SETTINGS} path={path} /></div>
      </aside>
      {/* iPad and small windows */}
      <aside className="hidden w-20 shrink-0 flex-col items-center border-r border-line bg-white py-3 md:sticky md:top-0 md:flex md:h-dvh xl:hidden">
        <Link href="/helm" aria-label="Helm home" className="mb-3 grid size-10 shrink-0 place-items-center rounded-full bg-primary text-white"><HelmCompass className="size-5" /></Link>
        <nav aria-label="Primary" className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto">
          {RAIL.map((n) => {
            const active = isActive(path, n.href);
            const inside = (
              <>
                <span className="relative"><n.icon className="size-5" aria-hidden="true" />
                  {n === TASKS && due > 0 && <span className="absolute -right-3 -top-1.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] font-semibold leading-4 text-white">{due > 99 ? "99+" : due}</span>}
                </span>
                {n.short ?? n.label}
              </>
            );
            return n.href
              ? <DropTarget key={n.label} onDrop={dropOn(n)}><Link href={n.href} aria-current={active ? "page" : undefined} className={`${rail} ${tone(active)}`}>{inside}</Link></DropTarget>
              : <button key={n.label} type="button" onClick={() => openAskHelm()} className={`${rail} ${tone(false)}`}>{inside}</button>;
          })}
          <button type="button" onClick={openMenu} className={`${rail} ${tone(["/events", "/discuss", "/areas", "/notebooks", "/review"].some((h) => isActive(path, h)))}`}><MoreHorizontal className="size-5" aria-hidden="true" />More</button>
        </nav>
        <Link href="/settings" aria-label="Settings" aria-current={isActive(path, "/settings") ? "page" : undefined}
          className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone(isActive(path, "/settings"))}`}><Settings className="size-5" aria-hidden="true" /></Link>
      </aside>
    </>
  );
}

const openMenu = () => window.dispatchEvent(new Event(OPEN_MENU));

/** Phone: the round menu button at the top left of every page. */
export function MenuButton() {
  return (
    <button type="button" onClick={openMenu} aria-label="Menu"
      className="grid size-11 shrink-0 place-items-center md:hidden">
      <span className="grid size-[38px] place-items-center rounded-full border border-line bg-white text-navy"><Menu className="size-[18px]" aria-hidden="true" /></span>
    </button>
  );
}

function DrawerContent({ onClose }: { onClose: () => void }) {
  const path = usePathname();
  const due = useDueCount();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("button")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !panel.current) return;
      // Keep Tab inside the open menu.
      const stops = [...panel.current.querySelectorAll<HTMLElement>("a, button")];
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      if (opener?.isConnected) opener.focus();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-navy/40 xl:hidden" onClick={onClose}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label="Menu" onClick={(e) => e.stopPropagation()}
        className="flex h-dvh w-[290px] max-w-[84vw] flex-col rounded-r-3xl bg-white pt-[env(safe-area-inset-top)] shadow-2xl">
        <div className="flex h-[72px] shrink-0 items-center justify-between pl-5 pr-3">
          <HelmWordmark />
          <button type="button" onClick={onClose} aria-label="Close menu" className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-muted"><X className="size-5" aria-hidden="true" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4"><Sections due={due} onPick={onClose} tall /></div>
        <div className="shrink-0 border-t border-line p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"><Row n={SETTINGS} path={path} onPick={onClose} tall /></div>
      </div>
    </div>
  );
}

/** The drawer itself, once per page. */
export function MenuDrawer() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(OPEN_MENU, on);
    return () => window.removeEventListener(OPEN_MENU, on);
  }, []);
  if (!open) return null;
  return <DrawerContent onClose={() => setOpen(false)} />;
}

/** Wraps a menu link so a task dragged onto it (Mac) is moved there. */
function DropTarget({ onDrop, children }: { onDrop?: (item: Item) => void; children: React.ReactNode }) {
  const { props } = useTaskDrop((item) => onDrop?.(item));
  if (!onDrop) return <>{children}</>;
  return <div {...props} className="rounded-xl data-[drop-over]:bg-primary-soft data-[drop-over]:ring-2 data-[drop-over]:ring-primary">{children}</div>;
}
