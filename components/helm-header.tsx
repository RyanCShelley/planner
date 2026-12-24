"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AskHelmDrawer } from "./ask-helm-drawer";
import { Bell, Plus, X } from "lucide-react";
import { HelmCompass, HelmWordmark } from "./brand/helm-compass";
import { MenuButton } from "./nav";
import { buttonClass } from "./ui/button";
import { CapturePanel, type CaptureMode } from "./capture-panel";
import { VoiceCaptureSheet } from "./voice-capture-sheet";
import { OPEN_ASK_HELM, OPEN_CAPTURE, OPEN_VOICE, openAskHelm } from "@/lib/data";
import { sendToHelm, setChatInput } from "@/lib/helm-chat";
import { enablePushNotifications, sendTestNotification } from "@/lib/integrations";

export function HelmHeader() {
  const [askOpen, setAskOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureMode, setCaptureMode] = useState<CaptureMode>("text");
  const [toast, setToast] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  // Tasks draws its own header: the Mac top bar keeps only Ask Helm + Capture there (Ryan, Dec 16), the iPhone none.
  // "What do I need?" left the header everywhere (Ryan, Dec 16); it opens from Celebrate > Resets.
  const path = usePathname() ?? "";
  const lean = path.startsWith("/actions") || path.startsWith("/companion");
  const onToday = path.startsWith("/helm"); // Today draws its own header; the panels below still live here.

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
      if (prompt) setChatInput(prompt);
      // Today keeps the chat beside the plan on iPad and Mac: go there instead of opening a second one.
      const docked = document.querySelector<HTMLElement>("[data-ask-docked] input");
      if (docked?.offsetParent) docked.focus();
      else setAskOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCaptureMode("text");
        setCaptureOpen(true);
      }
    };
    const onVoice = () => setVoiceOpen(true);
    window.addEventListener(OPEN_CAPTURE, onCapture);
    window.addEventListener(OPEN_ASK_HELM, onAsk);
    window.addEventListener(OPEN_VOICE, onVoice);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_CAPTURE, onCapture);
      window.removeEventListener(OPEN_ASK_HELM, onAsk);
      window.removeEventListener(OPEN_VOICE, onVoice);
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
      {!onToday && <header className={`${lean ? "max-md:hidden " : ""}sticky top-0 z-30 flex min-h-[56px] shrink-0 items-center justify-between border-b border-line bg-white/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur md:h-16 md:min-h-0 md:justify-end md:px-8 md:pt-0`}>
        <div className="-ml-1 flex items-center gap-2 md:hidden"><MenuButton /><HelmWordmark /></div>

        <div className="flex shrink-0 items-center gap-1 md:gap-2">
          {!lean && <button
            type="button"
            onClick={() => setSetupOpen((v) => !v)}
            aria-label="Notifications"
            aria-expanded={setupOpen}
            className="relative grid size-11 place-items-center rounded-[var(--radius-control)] text-muted transition-colors hover:bg-surface-muted hover:text-navy md:size-10"
          >
            <Bell className="size-5" strokeWidth={2} aria-hidden="true" />
          </button>}

          <button
            type="button"
            onClick={() => setAskOpen(true)}
            className={buttonClass("secondary", "md", "max-md:hidden")}
          >
            <HelmCompass className="size-[18px] text-primary" />
            <span>Ask Helm</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCaptureMode("text");
              setCaptureOpen(true);
            }}
            aria-label="Quick Capture"
            className={buttonClass("primary", "md", "max-md:hidden")}
          >
            <Plus className="size-4" strokeWidth={2.5} aria-hidden="true" />
            <span>Capture</span>
            <kbd className="ml-1 rounded bg-white/20 px-1.5 py-0.5 font-sans text-[11px] font-medium text-white">⌘K</kbd>
          </button>
        </div>

        {setupOpen && (
          <div className="absolute right-4 top-full z-40 mt-2 w-72 rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-[0_12px_32px_rgba(11,36,54,0.14)] md:right-8">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-navy">Notifications</span>
              <button onClick={() => setSetupOpen(false)} aria-label="Close" className="grid size-9 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-surface-muted hover:text-navy">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-2">
              <button
                onClick={handleEnablePush}
                className={buttonClass("primary", "lg", "w-full justify-start")}
              >
                Enable notifications
              </button>
              {statusMsg && <p role="status" className="pt-1 text-xs text-[var(--muted)]">{statusMsg}</p>}
            </div>
          </div>
        )}
      </header>}

      <CapturePanel open={captureOpen} mode={captureMode} onClose={() => setCaptureOpen(false)} onSaved={flashToast} />

      {toast && (
        <div role="status" className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-[var(--radius-control)] bg-navy px-4 py-2.5 text-sm font-medium text-white shadow-[0_12px_32px_rgba(11,36,54,0.2)] md:bottom-6">
          ✓ {toast}
        </div>
      )}

      <AskHelmDrawer open={askOpen} onClose={() => setAskOpen(false)} />
      <VoiceCaptureSheet
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        onSend={(text, originalTranscript) => {
          void sendToHelm(text, { originalTranscript });
          openAskHelm();
        }}
      />
    </>
  );
}
