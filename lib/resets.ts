"use client";

// "What do I need?": Ryan's private resets, by what he's short on. Using one is never logged.
import { useEffect, useRef } from "react";
import { db, mutate, useTableRows } from "./data";

export type ResetKind = "comfort" | "energy" | "significance" | "avoiding";
export type Reset = { id: string; kind: ResetKind; title: string; minutes: number; sort: number };

export const RESET_KINDS: { key: ResetKind; label: string; color: string }[] = [
  { key: "comfort", label: "Comfort", color: "#2474C6" },
  { key: "energy", label: "Energy", color: "#D9711C" },
  { key: "significance", label: "Significance", color: "#C99700" },
  { key: "avoiding", label: "Avoiding", color: "#5B6B7A" },
];
export const resetKind = (k: ResetKind) => RESET_KINDS.find((x) => x.key === k)!;

/** The resets menu; the first load seeds Ryan's list once. */
export function useResets() {
  const { rows } = useTableRows<Reset>("resets", () =>
    db().from("resets").select("id,kind,title,minutes,sort").is("archived_at", null).order("sort").order("created_at"), [], "resets:active");
  const seeded = useRef(false);
  useEffect(() => {
    if (rows && rows.length === 0 && !seeded.current) {
      seeded.current = true;
      void mutate(db().rpc("seed_resets"), "resets");
    }
  }, [rows]);
  return { resets: rows ?? [], loading: rows === null };
}

export const addReset = (kind: ResetKind, title: string, minutes: number) =>
  mutate(db().from("resets").insert({ kind, title: title.trim().slice(0, 200), minutes, sort: Date.now() % 1_000_000_000 }), "resets");
export const updateReset = (id: string, patch: Partial<Pick<Reset, "title" | "minutes">>) =>
  mutate(db().from("resets").update(patch).eq("id", id), "resets");
export const archiveReset = (id: string) =>
  mutate(db().from("resets").update({ archived_at: new Date().toISOString() }).eq("id", id));

export const OPEN_RESETS = "helm:open-resets";
export const openResets = () => window.dispatchEvent(new Event(OPEN_RESETS));
