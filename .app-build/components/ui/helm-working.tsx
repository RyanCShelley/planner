"use client";

import { ShipWheel } from "lucide-react";

/**
 * One "Helm is working" look for every AI wait (voice cleanup, find similar, draft, ask): the helm wheel turns.
 * Under prefers-reduced-motion it holds still.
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
