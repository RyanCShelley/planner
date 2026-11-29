"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AskHelmDrawer } from "./ask-helm-drawer";
import { HelmMark } from "./helm-mark";
import { CapturePanel, type CaptureMode } from "./capture-panel";
import { OPEN_ASK_HELM, OPEN_CAPTURE } from "@/lib/data";
import { connectGoogleCalendar, enablePushNotifications, sendTestNotification } from "@/lib/integrations";

export function HelmHeader() {
  const [askOpen, setAskOpen] = useState(false);
  const [askPrompt, setAskPrompt] = useState<string>("");
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureMode, setCaptureMode] = useState<CaptureMode>("text");
  const [toast, setToast] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);


  function flashToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  }

  useEffect(() => {
    const onCapture = (e: Event) => {
      const mode = (e as CustomEvent<CaptureMode>).detail || "text";
      setCaptureMode(mode);
      setCaptureOpen(true);
    };
    const onAsk = (e: Event) => {
      const prompt = (e as CustomEvent<string>).detail || "";
      setAskPrompt(prompt);
      setAskOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCaptureMode("text");
        setCaptureOpen(true);
      }
    };
    window.addEventListener(OPEN_CAPTURE, onCapture);
    window.addEventListener(OPEN_ASK_HELM, onAsk);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_CAPTURE, onCapture);
      window.removeEventListener(OPEN_ASK_HELM, onAsk);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  async function handleEnablePush() {
    setStatusMsg("Enabling notifications…");
    try {
      if (!(await enablePushNotifications())) {
        setStatusMsg(null);
        return;
      }
      const { sent, devices } = await sendTestNotification();
      setStatusMsg(sent ? `Test sent to ${sent} of ${devices} registered devices.` : "No device accepted the test notification.");
    } catch (error) {
      setStatusMsg(error instanceof Error ? error.message : "Could not enable or test notifications.");
    }
  }

  return (
    <>
      <header className="sticky top-0 z-30 flex min-h-[60px] shrink-0 items-center justify-between border-b border-[#E4E7E5] bg-white px-4 pt-[env(safe-area-inset-top)] md:h-14 md:min-h-0 md:justify-end md:px-6 md:pt-0">
        {/* Mobile Brand Lockup */}
        <Link href="/actions" className="flex shrink-0 items-center gap-2 font-semibold text-[#0B2436] md:hidden">
          <HelmMark className="h-7 w-10 text-[#0B2436]" />
          <span className="text-[20px] font-bold tracking-[-0.6px] whitespace-nowrap">Helm</span>
        </Link>

        <div className="flex shrink-0 items-center gap-2 md:gap-2.5">
          {/* Mobile Notification Bell Icon (44x44 touch target) */}
          <button
            type="button"
            onClick={() => setSetupOpen((v) => !v)}
            aria-label="Sync and Alerts"
            className="relative grid size-11 place-items-center rounded-full text-[#0B2436] transition hover:bg-[#F3F6F5] md:hidden"
          >
            <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
          </button>

          {/* Desktop Sync & Alerts Pill */}
          <button
            type="button"
            onClick={() => setSetupOpen((v) => !v)}
            className="hidden h-9 items-center whitespace-nowrap rounded-full border border-[#E4E7E5] bg-[#F8F8F6] px-3.5 text-xs font-medium text-[#0B2436] transition hover:bg-[#F3F6F5] md:inline-flex"
          >
            Sync &amp; Alerts
          </button>

          {/* Ask Helm AI Pill (Compact on mobile, unchanged on desktop) */}
          <button
            type="button"
            onClick={() => {
              setAskPrompt("");
              setAskOpen(true);
            }}
            className="hidden h-10 shrink-0 md:inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0B2436] px-3.5 text-xs font-medium text-white transition hover:bg-[#173C50] md:h-9 md:gap-2"
          >
            <HelmMark className="h-4 w-6 text-white md:h-5 md:w-7" />
            <span>Ask Helm</span>
          </button>

          {/* Desktop + Capture Pill (Removed from mobile header; mobile uses floating FAB) */}
          <button
            type="button"
            onClick={() => {
              setCaptureMode("text");
              setCaptureOpen(true);
            }}
            aria-label="Quick Capture"
            className="hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#1F4D45] px-4 text-xs font-medium text-white transition hover:bg-[#286459] md:inline-flex"
          >
            <span>+ Capture</span>
            <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] text-white/90">⌘K</span>
          </button>
        </div>

        {setupOpen && (
          <div className="absolute right-4 top-full z-40 mt-2 w-72 rounded-xl border border-[#E4E7E5] bg-white p-4 shadow-xl md:right-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#64716D]">Sync &amp; Alerts</span>
              <button onClick={() => setSetupOpen(false)} className="grid size-8 place-items-center rounded-full text-xs text-[#64716D] hover:bg-[#F3F6F5] hover:text-[#0B2436]">
                ✕
              </button>
            </div>
            <div className="space-y-2">
              <button
                onClick={connectGoogleCalendar}
                className="min-h-[44px] w-full rounded-lg border border-[#E4E7E5] bg-[#F8F8F6] px-3 py-2 text-left text-xs font-medium text-[#0B2436] hover:border-[#1F4D45]"
              >
                Connect Google Calendar
              </button>
              <button
                onClick={handleEnablePush}
                className="min-h-[44px] w-full rounded-lg bg-[#1F4D45] px-3 py-2 text-left text-xs font-medium text-white hover:bg-[#286459]"
              >
                Enable Phone &amp; Desktop Notifications
              </button>
              {statusMsg && <p role="status" className="pt-1 text-xs text-[#64716D]">{statusMsg}</p>}
            </div>
          </div>
        )}
      </header>

      <CapturePanel open={captureOpen} mode={captureMode} onClose={() => setCaptureOpen(false)} onSaved={flashToast} />

      {toast && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#0B2436] px-4 py-2 text-xs font-medium text-white shadow-xl md:bottom-6">
          ✓ {toast}
        </div>
      )}

      <AskHelmDrawer open={askOpen} initialPrompt={askPrompt} onClose={() => setAskOpen(false)} />
    </>
  );
}
