"use client";

import { useEffect, useRef, useState } from "react";
import { ERROR } from "@/lib/data";

// Only one side panel (task details or Quick Capture) is open at a time.
const PANEL_OPEN = "helm:panel-open";
const DESKTOP = "(min-width: 768px)";

/**
 * Opens a <dialog> as a bottom sheet on iPhone (modal, sized to the visible viewport so the keyboard
 * never hides it). With `panel`, on Mac it opens instead as a non-modal right-hand panel: the list
 * beside it stays usable, Esc closes it and focus returns to whatever opened it. A "card" floats over the
 * calendar instead (Akiflow style), so the list keeps its full width.
 */
export function useMobileDialog(open: boolean, { panel = false, onClose }: {
  /** "side": a right-hand panel that the page makes room for. "card": a floating card over the calendar. */
  panel?: false | "side" | "card";
  onClose?: () => void;
} = {}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    const asPanel = panel && window.matchMedia(DESKTOP).matches;
    const token = Math.random().toString(36).slice(2);
    if (!dialog.open) {
      if (asPanel) dialog.show();
      else dialog.showModal();
    }
    if (asPanel) {
      if (panel === "side") document.body.dataset.panel = "open";
      dialog.querySelector<HTMLElement>("[autofocus], input:not([type=checkbox]), textarea, [contenteditable]")?.focus();
    }
    if (panel) window.dispatchEvent(new CustomEvent(PANEL_OPEN, { detail: token }));

    const viewport = window.visualViewport;
    function fitViewport() {
      if (!viewport || !dialog) return;
      dialog.style.setProperty("--sheet-height", `${Math.floor(viewport.height * 0.9)}px`);
      dialog.style.setProperty("--sheet-bottom", `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
    }
    const report = (event: Event) => setError((event as CustomEvent<string>).detail);
    const otherPanel = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== token) closeRef.current?.();
    };
    // A non-modal dialog gets no cancel event from Esc, so handle it here.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        closeRef.current?.();
      }
    };

    fitViewport();
    viewport?.addEventListener("resize", fitViewport);
    viewport?.addEventListener("scroll", fitViewport);
    window.addEventListener(ERROR, report);
    if (panel) window.addEventListener(PANEL_OPEN, otherPanel);
    if (asPanel) window.addEventListener("keydown", onKey);
    return () => {
      viewport?.removeEventListener("resize", fitViewport);
      viewport?.removeEventListener("scroll", fitViewport);
      window.removeEventListener(ERROR, report);
      window.removeEventListener(PANEL_OPEN, otherPanel);
      window.removeEventListener("keydown", onKey);
      if (dialog.open) dialog.close();
      if (asPanel) delete document.body.dataset.panel;
      setError(null);
      // Return focus to the row or button that opened the panel, unless focus already moved elsewhere.
      if (asPanel && opener?.isConnected && (!document.activeElement || document.activeElement === document.body || dialog.contains(document.activeElement))) {
        opener.focus();
      }
    };
  }, [open, panel]);

  return { ref, error };
}
