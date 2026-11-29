"use client";

import { useEffect, useRef, useState } from "react";
import { ERROR } from "@/lib/data";

export function useMobileDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    if (!dialog.open) dialog.showModal();

    const viewport = window.visualViewport;
    function fitViewport() {
      if (!viewport || !dialog) return;
      dialog.style.setProperty("--sheet-height", `${Math.floor(viewport.height * 0.9)}px`);
      dialog.style.setProperty("--sheet-bottom", `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
    }
    const report = (event: Event) => setError((event as CustomEvent<string>).detail);

    fitViewport();
    viewport?.addEventListener("resize", fitViewport);
    viewport?.addEventListener("scroll", fitViewport);
    window.addEventListener(ERROR, report);
    return () => {
      viewport?.removeEventListener("resize", fitViewport);
      viewport?.removeEventListener("scroll", fitViewport);
      window.removeEventListener(ERROR, report);
      if (dialog.open) dialog.close();
      setError(null);
    };
  }, [open]);

  return { ref, error };
}
