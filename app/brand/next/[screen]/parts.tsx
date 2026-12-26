"use client";
// Prototype only. Built from Helm's own mark, area icons, tokens.
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowUp, BarChart3, CalendarCheck2, Check, Compass, Flame, FolderKanban, GalleryHorizontalEnd, Layers, Menu, Mic, NotebookPen, Plus, Settings, X } from "lucide-react";
import { HelmCompass } from "@/components/brand/helm-compass";
import { AreaIcon } from "@/lib/icons";
import { AREA, type AreaKey } from "./data";

/** Skipper: the whole mark, never cropped. On color it sits on a white disc. */
export function SkipperMark({ size = 28, disc = true, className = "" }: { size?: number; disc?: boolean; className?: string }) {
  return (
    <span aria-hidden="true" style={{ width: size, height: size }} className={`grid shrink-0 place-items-center ${disc ? "rounded-full bg-white" : ""} ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/skipper/skipper-full.png" alt="" style={disc ? { width: size * 0.74, height: size * 0.74 } : { width: size, height: size }} className="object-contain" />
    </span>
  );
}
export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-white"><HelmCompass className="size-5" /></span>
      <span className="text-[21px] font-bold tracking-[-0.03em] text-navy">helm.</span>
    </span>
  );
}

const NAV = [
  [["today", "Today", CalendarCheck2], ["tasks", "Tasks", Layers], ["projects", "Projects", FolderKanban], ["skipper", "Skipper", Compass]],
  [["decks", "Decks", GalleryHorizontalEnd], ["", "Notebooks", NotebookPen], ["", "Weekly review", BarChart3], ["", "Disciplines", Flame]],
] as const;

function NavList({ at, onPick }: { at: string; onPick?: () => void }) {
  return (
    <nav aria-label="Primary" className="space-y-4">
      {NAV.map((group, g) => (
        <ul key={g} className={`space-y-0.5 ${g ? "border-t border-line pt-4" : ""}`}>
          {group.map(([to, label, Icon]) => {
            const on = to === at;
            const cls = `flex h-11 w-full items-center gap-3 rounded-xl px-3 text-[15px] xl:h-10 xl:text-sm ${on ? "bg-primary-soft font-semibold text-primary" : "font-medium text-navy hover:bg-surface-muted"}`;
            const inside = <>{to === "skipper" ? <SkipperMark size={26} disc={false} className="-mx-1" /> : <Icon className={`size-[18px] ${on ? "text-primary" : "text-muted"}`} aria-hidden="true" />}{label}</>;
            return <li key={label}>{to ? <Link href={`/brand/next/${to}`} onClick={onPick} aria-current={on ? "page" : undefined} className={cls}>{inside}</Link>
              : <span title="Not part of this round" className={`${cls} cursor-default`}>{inside}</span>}</li>;
          })}
        </ul>
      ))}
      <div className="border-t border-line pt-4"><Link href="/brand/next/settings" onClick={onPick} aria-current={at === "settings" ? "page" : undefined} className={`flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] xl:h-10 xl:text-sm ${at === "settings" ? "bg-primary-soft font-semibold text-primary" : "font-medium text-navy hover:bg-surface-muted"}`}><Settings className={`size-[18px] ${at === "settings" ? "text-primary" : "text-muted"}`} aria-hidden="true" />Settings</Link></div>
    </nav>
  );
}

export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-[60px] flex-1 cursor-pointer items-center justify-between gap-4 text-[16px] font-bold">{label}
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden="true" className="relative h-8 w-[52px] shrink-0 rounded-full bg-line-strong transition-colors after:absolute after:left-1 after:top-1 after:size-6 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2" /></label>
  );
}

/** The menu on its own, for screens without the usual header. */
export function MenuButton({ at, light }: { at: string; light?: boolean }) {
  const [open, setOpen] = useState(false);
  return (<>
    <button type="button" aria-label="Menu" onClick={() => setOpen(true)} className={`grid size-11 place-items-center rounded-full ${light ? "bg-white/15 text-white" : "border border-line bg-white"}`}><Menu className="size-[18px]" aria-hidden="true" /></button>
    {open && (
      <div className="fixed inset-0 z-50 bg-navy/40 text-navy" onClick={() => setOpen(false)}>
        <div role="dialog" aria-label="Menu" onClick={(e) => e.stopPropagation()} className="h-dvh w-[290px] rounded-r-3xl bg-white px-3">
          <div className="flex h-[72px] items-center justify-between pl-2"><Wordmark /><button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="grid size-11 place-items-center text-muted"><X className="size-5" /></button></div>
          <NavList at={at} onPick={() => setOpen(false)} />
        </div>
      </div>
    )}
  </>);
}

const TOPICS = ["family", "church", "leadership"];

export function Shell({ at, title, sub, action, children, bar = true, back }: { at: string; title: string; back?: () => void; sub?: string; action?: React.ReactNode; children: React.ReactNode; bar?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-dvh overflow-x-clip bg-bg text-navy">
      <aside className="sticky top-0 hidden h-dvh w-[217px] shrink-0 flex-col border-r border-line bg-white xl:flex">
        <div className="flex h-[72px] items-center px-5"><Wordmark /></div>
        <div className="flex-1 overflow-y-auto px-3">
          <NavList at={at} />
          {at === "skipper" && (
            <div className="mt-4 border-t border-line pt-4">
              <div className="mb-1 flex items-center justify-between pl-3 text-xs font-semibold text-muted">Topics
                <button type="button" aria-label="New topic" className="grid size-8 place-items-center rounded-lg hover:bg-surface-muted"><Plus className="size-4" aria-hidden="true" /></button></div>
              {TOPICS.map((t) => <button key={t} type="button" className="flex h-9 w-full items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-surface-muted"><span className="text-muted">#</span>{t}</button>)}
            </div>
          )}
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className={`sticky top-0 z-30 flex items-center gap-2.5 bg-bg/95 px-4 py-3 backdrop-blur xl:static xl:px-10 xl:pb-4 xl:pt-9`}>
          <button type="button" aria-label="Menu" onClick={() => setOpen(true)} className={`-ml-1 size-11 shrink-0 place-items-center xl:hidden ${back ? "hidden" : "grid"}`}>
            <span className="grid size-[38px] place-items-center rounded-full border border-line bg-white"><Menu className="size-[18px]" aria-hidden="true" /></span></button>
          {back && <button type="button" aria-label="Back to decks" onClick={back} className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full text-primary xl:-ml-3"><ArrowLeft className="size-5" aria-hidden="true" /></button>}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[23px] font-bold leading-7 tracking-[-0.02em] xl:text-[32px] xl:leading-9">{title}</h1>
            {sub && <p className="truncate text-[13px] text-muted xl:mt-0.5 xl:text-sm">{sub}</p>}
          </div>
          {action}
        </header>
        <main className={`min-w-0 flex-1 px-4 ${bar ? "pb-28" : "pb-6"} xl:px-10`}>{children}</main>
      </div>
      {bar && (
        <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-bg via-bg/95 to-transparent px-3 pb-3 pt-6 xl:hidden"><SkipperBar /></div>
      )}
      {open && (
        <div className="fixed inset-0 z-50 bg-navy/40 xl:hidden" onClick={() => setOpen(false)}>
          <div role="dialog" aria-label="Menu" onClick={(e) => e.stopPropagation()} className="h-dvh w-[290px] rounded-r-3xl bg-white px-3">
            <div className="flex h-[72px] items-center justify-between pl-2"><Wordmark /><button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="grid size-11 place-items-center text-muted"><X className="size-5" /></button></div>
            <NavList at={at} onPick={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

export function SkipperBar({ onSend }: { onSend?: (t: string) => void }) {
  const [t, setT] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (t.trim()) { onSend?.(t.trim()); setT(""); } }}
      className="flex h-[54px] items-center gap-1 rounded-full border border-line bg-white pl-1.5 pr-2 shadow-[0_4px_18px_rgba(16,35,55,0.10)]">
      <button type="button" aria-label="Capture a task or photo" className="grid size-10 shrink-0 place-items-center rounded-full text-navy hover:bg-surface-muted"><Plus className="size-5" aria-hidden="true" /></button>
      <input value={t} onChange={(e) => setT(e.target.value)} aria-label="Message Skipper" placeholder="Message Skipper" className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted" />
      {t.trim() ? <button aria-label="Send" className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-white"><ArrowUp className="size-[18px]" strokeWidth={2.6} aria-hidden="true" /></button>
        : <Link href="/brand/next/talk" aria-label="Talk with Skipper out loud" className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-white"><Mic className="size-[18px]" aria-hidden="true" /></Link>}
    </form>
  );
}

export function AreaTag({ area, light }: { area: AreaKey; light?: boolean }) {
  const a = AREA[area];
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-semibold ${light ? "text-white" : "text-navy"}`}>
      <span className="grid size-6 place-items-center rounded-full" style={{ background: light ? a.color : "#E8F0FA", color: light ? "#102337" : "#1765C0" }}><AreaIcon icon={a.icon} className="size-3.5" /></span>
      {a.name}
    </span>
  );
}

/** The weeks from the start of a goal to its date, as a course: sailed, here, ahead. */
export function Course({ week, weeks, light }: { week: number; weeks: number; light?: boolean }) {
  return (
    <span role="img" aria-label={`Week ${week} of ${weeks}`} className="flex w-full items-center gap-1">
      {Array.from({ length: weeks }, (_, i) => i + 1).map((n) => (
        <span key={n} className={`h-1.5 rounded-full ${n === week ? "w-6 shrink-0" : "min-w-0 flex-1"} ${light
          ? n < week ? "bg-white" : n === week ? "bg-[#F2C744]" : "bg-white/30"
          : n < week ? "bg-primary" : n === week ? "bg-sunlight" : "bg-line"}`} />
      ))}
    </span>
  );
}

export function ActionCheck({ text, done, onToggle, light }: { text: string; done: boolean; onToggle: () => void; light?: boolean }) {
  return (
    <button type="button" aria-pressed={done} onClick={onToggle}
      className={`flex min-h-12 w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-[15px] font-semibold leading-snug transition-colors ${done
        ? "bg-primary text-white" : light ? "bg-white text-navy" : "bg-primary-soft text-navy hover:bg-[#D8EAFC]"}`}>
      <span className={`grid size-6 shrink-0 place-items-center rounded-full border-2 ${done ? "border-white bg-white text-primary" : "border-primary bg-white text-transparent"}`}><Check className="size-3.5" strokeWidth={3.5} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">{text}</span>
    </button>
  );
}
