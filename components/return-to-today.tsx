"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { IN_APP } from "@/lib/app-shell";
import { today } from "@/lib/dates";
import { goesToToday, lastLink, noteLink } from "@/lib/return-today";
import { hasUnfinished } from "@/lib/unfinished";

/** A tapped notification or widget reports in a moment after the app comes back, so wait for it. */
const SETTLE_MS = 350;
/** If one reports later than that, it still wins over a move to Today made this recently. */
const LATE_LINK_MS = 5000;

const installed = () => IN_APP || window.matchMedia("(display-mode: standalone)").matches
  || (navigator as { standalone?: boolean }).standalone === true;

const NOT_TEXT = new Set(["checkbox", "radio", "range", "color", "file", "button", "submit", "reset", "search"]);
const textIn = (el: Element) =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.textContent ?? "";

/** Coming back to the installed app on a new day, or after about five minutes, opens Today (lib/return-today.ts). */
export function ReturnToToday() {
  const router = useRouter();
  const path = useRef("");
  path.current = usePathname() ?? "";

  useEffect(() => {
    if (!installed()) return;
    let left: { at: number; day: string } | null = null;
    let moved = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Fields he has typed in since they appeared. Ones that save themselves are marked data-autosaves, and say
    // through useUnfinished when something in them isn't saved yet.
    const typed = new Set<Element>();

    const onInput = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLElement) || el.closest("[data-autosaves]")) return;
      if (el instanceof HTMLInputElement ? !NOT_TEXT.has(el.type) : el instanceof HTMLTextAreaElement || el.isContentEditable) typed.add(el);
    };
    const halfTyped = () => {
      for (const el of typed) if (!el.isConnected) typed.delete(el);
      return [...typed].some((el) => textIn(el).trim() !== "");
    };
    const settle = () => {
      const was = left;
      left = null;
      if (!goesToToday({ installed: true, path: path.current, left: was, now: Date.now(), day: today(), linkedAt: lastLink(),
        unfinished: hasUnfinished() || halfTyped() })) return;
      moved = Date.now();
      router.push("/helm");
    };
    const onVisibility = () => {
      clearTimeout(timer);
      if (document.visibilityState === "hidden") left ??= { at: Date.now(), day: today() };
      else if (left) timer = setTimeout(settle, SETTLE_MS);
    };
    // The service worker says when a tapped notification is opening a page (public/sw.js).
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== "helm:notification" || typeof e.data.url !== "string") return;
      noteLink();
      if (Date.now() - moved < LATE_LINK_MS) router.push(e.data.url);
    };

    document.addEventListener("input", onInput, true);
    document.addEventListener("visibilitychange", onVisibility);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("visibilitychange", onVisibility);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [router]);

  return null;
}
