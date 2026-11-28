"use client";

import { useState } from "react";
import { AskHelmDrawer } from "./ask-helm-drawer";
import { HelmMark } from "./helm-mark";
import { db, mutate } from "@/lib/data";
import { connectGoogleCalendar, enablePushNotifications, extractImageList, sendTestNotification } from "@/lib/integrations";

export function HelmHeader() {
  const [askOpen, setAskOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureText, setCaptureText] = useState("");
  const [capturing, setCapturing] = useState(false);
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

  async function saveCapture(e: React.FormEvent) {
    e.preventDefault();
    const lines = captureText.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length || capturing) return;
    setCapturing(true);
    try {
      await mutate(db().from("items").insert(lines.map((title) => ({ title }))));
      setCaptureText("");
      setCaptureOpen(false);
    } finally {
      setCapturing(false);
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCapturing(true);
    try {
      const lines = await extractImageList(file);
      if (lines.length) setCaptureText((prev) => (prev ? `${prev}\n${lines.join("\n")}` : lines.join("\n")));
    } finally {
      setCapturing(false);
      e.target.value = "";
    }
  }

  return (
    <>
      <div className="relative flex h-14 shrink-0 items-center justify-between border-b border-[#E4E7E5] bg-white px-5 md:justify-end md:px-6">
        <div className="flex items-center gap-2 font-semibold text-[#0B2436] md:hidden">
          <HelmMark className="h-6 w-9 text-[#0B2436]" />
          <span className="text-lg tracking-tight">Helm</span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setSetupOpen((v) => !v)}
            className="inline-flex h-9 items-center rounded-full border border-[#E4E7E5] bg-[#F8F8F6] px-3.5 text-xs font-medium text-[#0B2436] transition hover:bg-[#F3F6F5]"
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
          <button
            onClick={() => setCaptureOpen(true)}
            className="inline-flex h-9 items-center rounded-full bg-[#1F4D45] px-4 text-xs font-medium text-white transition hover:bg-[#286459]"
          >
            + Capture
          </button>
        </div>

        {setupOpen && (
          <div className="absolute right-5 top-full z-40 mt-2 w-72 rounded-xl border border-[#E4E7E5] bg-white p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#64716D]">Connections</span>
              <button onClick={() => setSetupOpen(false)} className="text-xs text-[#64716D] hover:text-[#0B2436]">✕</button>
            </div>
            <div className="space-y-2">
              <button
                onClick={connectGoogleCalendar}
                className="w-full rounded-lg border border-[#E4E7E5] bg-[#F8F8F6] px-3 py-2 text-left text-xs font-medium text-[#0B2436] hover:border-[#1F4D45]"
              >
                Connect Google Calendar
              </button>
              <button
                onClick={handleEnablePush}
                className="w-full rounded-lg bg-[#1F4D45] px-3 py-2 text-left text-xs font-medium text-white hover:bg-[#286459]"
              >
                Enable Phone &amp; Desktop Notifications
              </button>
              {statusMsg && <p className="pt-1 text-xs text-[#64716D]">{statusMsg}</p>}
            </div>
          </div>
        )}
      </div>

      {captureOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-[#0B2436]/35 p-4"
          onClick={() => setCaptureOpen(false)}
        >
          <form
            onSubmit={saveCapture}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E4E7E5] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E4E7E5] bg-[#F8F8F6] px-5 py-3.5">
              <span className="text-sm font-semibold text-[#0B2436]">Quick Capture</span>
              <label className="cursor-pointer rounded-full border border-[#E4E7E5] bg-white px-3 py-1 text-xs font-medium text-[#0B2436] hover:bg-[#F3F6F5]">
                📷 Snap / Upload List
                <input type="file" accept="image/*" capture="environment" onChange={handlePhotoUpload} className="hidden" />
              </label>
            </div>
            <div className="p-5">
              <textarea
                value={captureText}
                onChange={(e) => setCaptureText(e.target.value)}
                rows={4}
                autoFocus
                placeholder="What's on your mind? One item per line — goes straight to Inbox."
                className="w-full resize-none rounded-xl border border-[#E4E7E5] bg-[#FAFAF8] p-3.5 text-sm leading-relaxed text-[#252825] outline-none focus:border-[#1F4D45] focus:bg-white"
              />
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-[#E4E7E5] bg-[#F8F8F6] px-5 py-3">
              <button
                type="button"
                onClick={() => setCaptureOpen(false)}
                className="rounded-lg border border-[#E4E7E5] bg-white px-3.5 py-1.5 text-xs font-medium text-[#252825]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={capturing || !captureText.trim()}
                className="rounded-lg bg-[#1F4D45] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
              >
                {capturing ? "Saving…" : "Save to Inbox ↵"}
              </button>
            </div>
          </form>
        </div>
      )}

      <AskHelmDrawer open={askOpen} onClose={() => setAskOpen(false)} />
    </>
  );
}
