"use client";

/**
 * "What do I need?" (Celebrations 4b). Restorative resets by what Ryan is short on: pick one,
 * start its timer, do it now. Private: nothing is logged and it never counts as a win.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { OPEN_RESETS, RESET_KINDS, resetKind, useResets, type Reset, type ResetKind } from "@/lib/resets";
import { Button } from "./ui/button";

export function ResetsSheet() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_RESETS, show);
    return () => window.removeEventListener(OPEN_RESETS, show);
  }, []);
  return open ? <Sheet onClose={() => setOpen(false)} /> : null;
}

const KIND_LABEL: Record<ResetKind, string> = { comfort: "Comfort", energy: "Energy", significance: "Significance", avoiding: "I'm avoiding something" };

function Sheet({ onClose }: { onClose: () => void }) {
  const { resets, loading } = useResets();
  const [kind, setKind] = useState<ResetKind>("comfort");
  const [picked, setPicked] = useState<string | null>(null);
  const [running, setRunning] = useState<Reset | null>(null);
  const list = resets.filter((r) => r.kind === kind);
  const chosen = list.find((r) => r.id === picked) ?? list[0] ?? null;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-navy/45 md:items-start md:justify-end md:bg-navy/10 md:p-6 md:pt-20" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="What do I need?" onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[20px] bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 shadow-[0_24px_60px_rgba(11,36,54,0.25)] md:max-w-[560px] md:rounded-[18px] md:px-7 md:pb-6">
        <button type="button" aria-label="Close" onClick={onClose}
          className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-muted hover:bg-surface-muted">
          <X className="size-4" />
        </button>
        {running ? <Timer reset={running} onDone={onClose} onBack={() => setRunning(null)} /> : (
          <>
            <h2 className="pr-8 text-[22px] font-bold tracking-tight text-navy">What do I need?</h2>
            <p className="text-sm text-muted">Restorative, not anesthetic. Pick one and do it now.</p>
            <div role="group" aria-label="What I'm short on" className="mt-3 flex flex-wrap gap-2">
              {RESET_KINDS.map((k) => {
                const on = k.key === kind;
                return (
                  <button key={k.key} type="button" aria-pressed={on} onClick={() => { setKind(k.key); setPicked(null); }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full border-2 px-3 text-sm font-semibold"
                    style={{
                      background: `color-mix(in srgb, ${k.color} 12%, white)`,
                      color: `color-mix(in srgb, ${k.color} 75%, #0B2436)`,
                      borderColor: on ? k.color : "transparent",
                    }}>
                    <i className="size-2 rounded-full" style={{ background: k.color }} />{KIND_LABEL[k.key]}
                  </button>
                );
              })}
            </div>
            <div role="radiogroup" aria-label="Resets" className="mt-3 flex flex-col gap-2">
              {list.map((r) => {
                const on = r.id === chosen?.id;
                return (
                  <button key={r.id} type="button" role="radio" aria-checked={on} onClick={() => setPicked(r.id)}
                    className={`flex min-h-12 items-center gap-3 rounded-[10px] border px-3.5 py-2.5 text-left text-[15px] transition-colors ${on ? "border-primary bg-primary-soft font-semibold" : "border-line bg-white hover:bg-surface-muted"}`}>
                    <span className="flex-1">{r.title}</span>
                    <span className="shrink-0 text-xs font-normal text-muted">{r.minutes} min</span>
                  </button>
                );
              })}
              {!loading && !list.length && <p className="py-2 text-sm text-muted">Nothing here yet. Add your own under Edit my resets.</p>}
              {loading && <p className="py-2 text-sm text-muted">Loading your resets…</p>}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link href="/celebrate?tab=resets" onClick={onClose} className="mr-auto text-sm font-semibold text-primary hover:underline">Edit my resets</Link>
              <Button variant="secondary" onClick={onClose} className="max-md:hidden">Close</Button>
              <Button disabled={!chosen} onClick={() => chosen && setRunning(chosen)} className="max-md:w-full">
                Start {chosen?.minutes ?? 5}-min timer
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** A plain countdown. When it ends, it says so; nothing is recorded either way. */
function Timer({ reset, onDone, onBack }: { reset: Reset; onDone: () => void; onBack: () => void }) {
  const [end] = useState(() => Date.now() + reset.minutes * 60_000);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  const done = left === 0;
  const k = resetKind(reset.kind);
  return (
    <div className="flex flex-col items-center py-4 text-center">
      <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
        style={{ background: `color-mix(in srgb, ${k.color} 12%, white)`, color: `color-mix(in srgb, ${k.color} 75%, #0B2436)` }}>
        <i className="size-2 rounded-full" style={{ background: k.color }} />{k.label}
      </span>
      <p className="mt-3 max-w-[40ch] text-lg font-semibold text-navy">{reset.title}</p>
      <div role="timer" aria-label="Time left" className="mt-4 font-mono text-[56px] font-bold tabular-nums leading-none text-navy">
        {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
      </div>
      <p aria-live="polite" className="mt-2 h-5 text-sm text-muted">{done ? "Time's up. How do you feel?" : "Phone down. Just this."}</p>
      <div className="mt-5 flex gap-2">
        {!done && <Button variant="secondary" onClick={onBack}>Pick another</Button>}
        <Button onClick={onDone}>Done</Button>
      </div>
    </div>
  );
}
