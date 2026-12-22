"use client";

import { useSyncExternalStore } from "react";

// Tasks deleted but still undoable: hidden everywhere, deleted for real when the Undo toast closes.
let pending: ReadonlySet<string> = new Set<string>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function usePendingDeletes() {
  return useSyncExternalStore(subscribe, () => pending, () => pending);
}

export function setPendingDelete(id: string, on: boolean) {
  const next = new Set(pending);
  if (on) next.add(id);
  else next.delete(id);
  pending = next;
  listeners.forEach((listener) => listener());
}
