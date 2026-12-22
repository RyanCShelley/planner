"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type AutosaveState = "idle" | "saving" | "saved";

/**
 * Saves `value` a moment after typing stops, and right away when the page is hidden or the
 * component unmounts (navigating away), so nothing typed is lost. `saved` is the stored value;
 * pass undefined until it has loaded so nothing is written early.
 */
export function useAutosave(value: string, saved: string | undefined, save: (v: string) => Promise<unknown> | void, delay = 800) {
  const latest = useRef({ value, saved, save });
  latest.current = { value, saved, save };
  const sent = useRef<string | null>(null);
  const [state, setState] = useState<AutosaveState>("idle");

  const flush = useCallback(async () => {
    const { value, saved, save } = latest.current;
    if (saved === undefined || value === saved || value === sent.current) return;
    sent.current = value;
    setState("saving");
    try {
      await save(value);
      setState("saved");
    } catch {
      sent.current = null; // let the next change or flush try again; the data layer shows the error
      setState("idle");
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void flush(), delay);
    return () => clearTimeout(timer);
  }, [value, delay, flush]);

  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && void flush();
    const onPageHide = () => void flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      void flush(); // leaving the page inside the app
    };
  }, [flush]);

  return { state, flush };
}
