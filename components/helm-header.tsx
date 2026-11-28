"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { AskHelmDrawer } from "./ask-helm-drawer";
import { connectGoogleCalendar, enablePushNotifications, sendTestNotification } from "@/lib/integrations";

const TITLES: Record<string, string> = {
  "/inbox": "Inbox",
  "/actions": "Today",
  "/bench": "Notes",
  "/projects": "Projects",
  "/review": "Weekly Review",
  "/areas": "Life Plan",
};

export function HelmHeader() {
  const path = usePathname();
  const [askOpen, setAskOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const title = Object.entries(TITLES).find(([k]) => path.startsWith(k))?.[1] ?? "Today";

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
      <header
        className="relative flex h-[74px] shrink-0 items-stretch justify-between border-b border-[#16374E] pr-4 md:h-[96px] md:pr-7"
        style={{
          background:
            "linear-gradient(180deg, rgba(11,36,54,0.16) 0%, rgba(11,36,54,0.10) 52%, rgba(11,36,54,0.60) 100%), url('/brand/ocean-banner.png') center 78%/cover no-repeat",
        }}
      >
        <div className="flex flex-1 items-stretch">
          <div className="flex shrink-0 items-center justify-center px-3 md:w-60 md:px-0">
            <img
              src="/brand/helm-logo.png"
              alt="Helm"
              className="h-11 w-auto object-contain drop-shadow md:h-16"
            />
          </div>
          <div className="flex items-end pb-3 pl-2 md:pb-3.5 md:pl-6">
            <h1 className="font-serif text-xl font-semibold tracking-tight text-white md:text-2xl">
              {title}
            </h1>
          </div>
        </div>

        <div className="flex items-end gap-2 pb-3 md:pb-3.5">
          <button
            onClick={() => setSetupOpen((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/25 bg-[#0B2436]/75 px-3 text-xs font-medium text-white backdrop-blur hover:bg-[#0B2436]"
          >
            Sync &amp; Alerts
          </button>
          <button
            onClick={() => setAskOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-xs font-medium text-[#0B2436] shadow-sm hover:bg-surface"
          >
            <img src="/brand/helm-mark.png" alt="" className="h-4 w-4 object-contain" />
            Ask Helm
          </button>
        </div>

        {setupOpen && (
          <div className="absolute right-4 top-full z-40 mt-2 w-72 rounded-xl border border-line bg-white p-4 shadow-xl">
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
      </header>

      <AskHelmDrawer open={askOpen} onClose={() => setAskOpen(false)} />
    </>
  );
}
