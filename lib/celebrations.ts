"use client";

// Celebrations: the menu, the wins log, and the event that opens a win's celebration.
import { useEffect, useMemo, useRef } from "react";
import { db, mutate, useTableRows } from "./data";
import type { Need, Size, WinKind } from "./celebrate";

export type Celebration = { id: string; title: string; need: Need; size: Size; sort: number; archived_at: string | null };
export type Win = {
  id: string; kind: WinKind; ref_key: string; title: string; mark: number | null;
  celebration_id: string | null; need: Need | null; celebrated_at: string | null; created_at: string;
};

/** The celebration menu. The first load seeds the starter items once (Ryan edits them). */
export function useCelebrations() {
  const { rows } = useTableRows<Celebration>("celebrations", () =>
    db().from("celebrations").select("id,title,need,size,sort,archived_at").is("archived_at", null).order("sort").order("created_at"), [], "celebrations:active");
  const seeded = useRef(false);
  useEffect(() => {
    if (rows && rows.length === 0 && !seeded.current) {
      seeded.current = true;
      void mutate(db().rpc("seed_celebrations"), "celebrations");
    }
  }, [rows]);
  return { celebrations: rows ?? [], loading: rows === null };
}

/** Every win, newest first. A year of wins is a few hundred rows. */
export function useWins() {
  const { rows } = useTableRows<Win>("wins", () =>
    db().from("wins").select("id,kind,ref_key,title,mark,celebration_id,need,celebrated_at,created_at").eq("prior", false).order("created_at", { ascending: false }).limit(1000), [], "wins:all");
  return { wins: rows ?? [], loading: rows === null };
}

/**
 * Logs a win once. Returns the new row only to the device that logged it first, so a win
 * noticed by two devices (or a reload) celebrates once.
 */
export async function recordWin(w: { kind: WinKind; ref_key: string; title: string; mark?: number | null }): Promise<Win | null> {
  const { data, error } = await db().from("wins")
    .upsert({ kind: w.kind, ref_key: w.ref_key, title: w.title.slice(0, 300), mark: w.mark ?? null },
      { onConflict: "user_id,kind,ref_key", ignoreDuplicates: true })
    .select("id,kind,ref_key,title,mark,celebration_id,need,celebrated_at,created_at");
  if (error) return null;
  return (data?.[0] as Win | undefined) ?? null;
}

export const pickCelebration = (win: Win, c: Celebration) =>
  mutate(db().from("wins").update({ celebration_id: c.id, need: c.need, celebrated_at: new Date().toISOString() }).eq("id", win.id));

export const addCelebration = (title: string, need: Need, size: Size) =>
  mutate(db().from("celebrations").insert({ title: title.trim().slice(0, 160), need, size, sort: Date.now() % 1_000_000_000 }), "celebrations");

export const addManualWin = (title: string) =>
  mutate(
    db().from("wins").insert({
      kind: "daily",
      ref_key: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim().slice(0, 300),
    }),
    "wins",
  );

export const updateCelebration = (id: string, patch: Partial<Pick<Celebration, "title" | "need" | "size">>) =>
  mutate(db().from("celebrations").update(patch).eq("id", id));

export const archiveCelebration = (id: string) =>
  mutate(db().from("celebrations").update({ archived_at: new Date().toISOString() }).eq("id", id));

// Opening a win's celebration from anywhere (the Wins tab's "Pick a celebration").
export const OPEN_CELEBRATION = "helm:open-celebration";
export const openCelebration = (win: Win) => window.dispatchEvent(new CustomEvent(OPEN_CELEBRATION, { detail: win }));

/** Wins still waiting for a celebration (Today's top 3 never asks for one). */
export function useUnpicked(wins: Win[]) {
  return useMemo(() => wins.filter((w) => w.kind !== "three" && !w.celebrated_at), [wins]);
}
