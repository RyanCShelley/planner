"use client";

import { useEffect, useState } from "react";
import { ShipWheel } from "lucide-react";

/**
 * One "Helm is working" look for every AI wait (organize, chunk, voice cleanup, scan, draft, ask).
 * The helm wheel turns, and the banner adds a sweeping bar plus an elapsed-seconds counter.
 * Under prefers-reduced-motion nothing moves: the counter still ticks, so the wait stays visibly alive.
 */

/** Add to a button while Helm works, so the disabled fade does not hide the turning wheel. */
export const HELM_BUSY = "disabled:opacity-100 cursor-progress";

/** Small turning helm wheel. Inherits text color, so it works inside primary buttons too. */
export function HelmWheel({ className = "size-3.5" }: { className?: string }) {
  return <ShipWheel aria-hidden="true" data-helm-working="" className={`helm-wheel shrink-0 ${className}`} />;
}

/** Inline label for buttons and short status lines: wheel + text. */
export function HelmWorkingLabel({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <HelmWheel />
      {label}
    </span>
  );
}

function useElapsedSeconds() {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const id = window.setInterval(() => setSecs(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);
  return secs;
}

/** Banner for longer waits that are not tied to one button (e.g. organizing the Inbox). */
export function HelmWorking({ label, className = "" }: { label: string; className?: string }) {
  const secs = useElapsedSeconds();
  return (
    <div role="status" aria-live="polite"
      className={`relative overflow-hidden rounded-[var(--radius-card)] border border-primary/20 bg-primary-soft px-3.5 py-2.5 ${className}`}>
      <div className="flex items-center gap-2.5 text-sm font-medium text-navy">
        <HelmWheel className="size-4 text-primary" />
        <span>{label}</span>
        {/* Counter is decorative for screen readers: the label already says Helm is working. */}
        {secs >= 2 && <span aria-hidden="true" className="ml-auto text-xs font-normal tabular-nums text-muted">{secs}s</span>}
      </div>
      <span aria-hidden="true" className="helm-sweep absolute inset-x-0 bottom-0 h-0.5" />
    </div>
  );
}
