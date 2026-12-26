"use client";
// Prototype only. The morning ritual as he set it: which steps, in what order, on which days. Kept in memory.
import { useSyncExternalStore } from "react";

/** `count` is how many cards a deck shows each morning; 0 means all. `mine` decks can be renamed or deleted. */
export type Step = { id: string; kind: "deck" | "money" | "core4" | "devotional" | "growth"; name: string; on: boolean; count: number };
type Ritual = { steps: Step[]; days: boolean[] };
const START: Ritual = {
  days: [true, true, true, true, true, true, true],
  steps: [
    { id: "life", kind: "deck", name: "Life plan", on: true, count: 1 },
    { id: "res", kind: "deck", name: "Resolutions", on: true, count: 3 },
    { id: "quotes", kind: "deck", name: "Quotes", on: false, count: 1 },
    { id: "money", kind: "money", name: "Finances", on: true, count: 1 },
    { id: "core4", kind: "core4", name: "Core 4", on: true, count: 0 },
    { id: "devotional", kind: "devotional", name: "Devotional", on: true, count: 0 },
    { id: "growth", kind: "growth", name: "Personal growth", on: true, count: 0 },
  ],
};
let ritual = START;
const subs = new Set<() => void>();
const set = (r: Ritual) => { ritual = r; subs.forEach((f) => f()); };
export const useRitual = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => ritual, () => START);
export const decksOf = (steps: Step[]) => steps.filter((s) => s.kind === "deck");
export const patchStep = (id: string, p: Partial<Step>) => set({ ...ritual, steps: ritual.steps.map((s) => (s.id === id ? { ...s, ...p } : s)) });
export const renameDeck = (id: string, name: string) => patchStep(id, { name });
export const newDeck = (name: string) => { const id = `k${Date.now()}`; const at = ritual.steps.map((s) => s.kind).lastIndexOf("deck") + 1; set({ ...ritual, steps: [...ritual.steps.slice(0, at), { id, kind: "deck", name, on: false, count: 1 }, ...ritual.steps.slice(at)] }); return id; };
export const removeDeck = (id: string) => set({ ...ritual, steps: ritual.steps.filter((s) => s.id !== id) });
export const moveStep = (id: string, d: number) => { const steps = [...ritual.steps]; const i = steps.findIndex((s) => s.id === id); const j = i + d; if (j < 0 || j >= steps.length) return; [steps[i], steps[j]] = [steps[j], steps[i]]; set({ ...ritual, steps }); };
export const toggleDay = (i: number) => set({ ...ritual, days: ritual.days.map((d, n) => (n === i ? !d : d)) });
/** The mockup's day is always a Friday. */
export const FRIDAY = 4;
