"use client";

import { useState } from "react";
import { AskHelmDrawer } from "./ask-helm-drawer";
import { HelmMark } from "./helm-mark";
import { connectGoogleCalendar, enablePushNotifications, sendTestNotification } from "@/lib/integrations";

export function HelmHeader() {
  const [askOpen, setAskOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleEnablePush() {
    setStatusMsg("Enabling notifications…");
    const ok = await enablePushNotifications();
    if (ok) {
      const res = await sendTestNotification().catch(() => null);
      setStatusMsg(res ? `Notifications enabled (${res.devices} device${res.devices === 1 ? "" : "s"}).` : "Notifications enabled.");
    } else {
      setStatusMsg(null);
    }
  }

  return (
    <>
      <div className="relative flex h-14 shrink-0 items-center justify-between border-b border-line bg-white px-5 md:justify-end md:px-7">
        <div className="flex items-center gap-2 font-semibold text-heading md:hidden">
          <HelmMark className="h-6 w-9 text-[#0B2436]" />
          <span className="text-lg tracking-tight">Helm</span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setSetupOpen((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-[#F8F8F6] px-3.5 text-xs font-medium text-[#0B2436] transition hover:bg-surface"
          >
            Sync &amp; Alerts
          </button>
          <button
            onClick={() => setAskOpen(true)}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-[#0B2436] px-3.5 text-xs font-medium text-white transition hover:bg-[#173C50]"
          >
            <HelmMark className="h-5 w-7 text-white" />
            <span>Ask Helm</span>
            <span className="rounded bg-[#B69B6C] px-1 py-0.5 text-[10px] font-bold italic text-[#0B2436]">AI</span>
          </button>
        </div>

        {setupOpen && (
          <div className="absolute right-5 top-full z-40 mt-2 w-72 rounded-xl border border-line bg-white p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">Connections</span>
              <button onClick={() => setSetupOpen(false)} className="text-xs text-muted hover:text-text">✕</button>
            </div>
            <div className="space-y-2">
              <button
                onClick={connectGoogleCalendar}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-left text-xs font-medium text-heading hover:border-button"
              >
                Connect Google Calendar
              </button>
              <button
                onClick={handleEnablePush}
                className="w-full rounded-lg bg-button px-3 py-2 text-left text-xs font-medium text-white hover:opacity-90"
              >
                Enable Phone &amp; Desktop Notifications
              </button>
              {statusMsg && <p className="pt-1 text-xs text-muted">{statusMsg}</p>}
            </div>
          </div>
        )}
      </div>

      <AskHelmDrawer open={askOpen} onClose={() => setAskOpen(false)} />
    </>
  );
}
