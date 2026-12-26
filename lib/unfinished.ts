"use client";

import { useEffect } from "react";

// Things on screen that would be lost by moving to another page: words not saved or sent, a recording under way.
// Opening on Today (components/return-to-today.tsx) stays put while there are any.
const held = new Set<symbol>();

export function useUnfinished(unfinished: boolean) {
  useEffect(() => {
    if (!unfinished) return;
    const mark = Symbol();
    held.add(mark);
    return () => {
      held.delete(mark);
    };
  }, [unfinished]);
}

export const hasUnfinished = () => held.size > 0;
