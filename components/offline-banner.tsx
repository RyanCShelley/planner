"use client";

import { useEffect, useState } from "react";
import { Check, CloudOff, RefreshCw } from "lucide-react";
import { syncOfflineNow, useOfflineSync } from "@/lib/data";

/** Calm sync status strip — completely hidden when online and caught up. */
export function OfflineBanner() {
  const { online, pendingCount, syncing, lastSyncedCount, lastSyncedAt, lastError } = useOfflineSync();
  const [showSynced, setShowSynced] = useState(false);

  useEffect(() => {
    if (!lastSyncedAt || lastSyncedCount === 0) return;
    setShowSynced(true);
    const t = setTimeout(() => setShowSynced(false), 3200);
    return () => clearTimeout(t);
  }, [lastSyncedAt, lastSyncedCount]);

  if (online && pendingCount === 0 && !syncing && !showSynced && !lastError) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-center gap-2 border-b border-line bg-white/95 px-4 py-1.5 text-xs font-medium text-navy backdrop-blur"
    >
      {!online ? (
        <>
          <CloudOff className="size-3.5 shrink-0 text-area-amber" aria-hidden="true" />
          <span>
            Offline · showing cached data
            {pendingCount > 0 && (
              <> · <strong>{pendingCount} {pendingCount === 1 ? "change" : "changes"}</strong> waiting to sync</>
            )}
          </span>
        </>
      ) : syncing ? (
        <>
          <RefreshCw className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
          <span>Syncing {pendingCount || "your"} {pendingCount === 1 ? "change" : "changes"}…</span>
        </>
      ) : pendingCount > 0 ? (
        <>
          <RefreshCw className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span>
            {pendingCount} {pendingCount === 1 ? "change" : "changes"} waiting to sync
            {lastError ? ` · ${lastError}` : ""}
          </span>
          <button
            type="button"
            onClick={() => void syncOfflineNow()}
            className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-[#D8EAFC]"
          >
            Sync now
          </button>
        </>
      ) : showSynced ? (
        <>
          <Check className="size-3.5 shrink-0 text-success" strokeWidth={2.5} aria-hidden="true" />
          <span className="text-success">
            Back online · synced {lastSyncedCount} {lastSyncedCount === 1 ? "change" : "changes"}
          </span>
        </>
      ) : null}
    </div>
  );
}
