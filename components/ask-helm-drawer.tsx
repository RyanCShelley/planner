"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { AskChat, AskTitle } from "./ask-helm";

/** The chat: full screen on iPhone, a right-hand panel on wider screens. */
export function AskHelmDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    // On a phone the keyboard would cover the answer he is waiting for.
    if (window.matchMedia("(min-width: 768px)").matches) input.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-navy/35" onClick={onClose}>
      <aside role="dialog" aria-modal="true" aria-label="Ask Helm" onClick={(e) => e.stopPropagation()}
        className="flex h-dvh w-full flex-col bg-white shadow-2xl md:max-w-md">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 pb-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))]">
          <AskTitle onNavigate={onClose} />
          <button type="button" onClick={onClose} aria-label="Close Ask Helm" className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-muted hover:text-navy"><X className="size-5" aria-hidden="true" /></button>
        </div>
        <AskChat inputRef={input} showHero />
      </aside>
    </div>
  );
}
