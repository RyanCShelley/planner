"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, Check, Search, X } from "lucide-react";
import { completeItem, saveCheckin } from "@/lib/data";
import { isListed } from "@/lib/tasks-view";
import type { Item } from "@/lib/types";

export const MAX_UP_NEXT = 4;

/** Deterministic top-4 fallback matching api/morning.py when no saved up_next_ids exist yet. */
export function fallbackUpNextIds(items: Item[], day: string, limit = MAX_UP_NEXT): string[] {
  const open = items.filter((i) => isListed(i) && !i.parent_id);
  const rank = (i: Item) => (i.picked_for === day && i.pick_rank ? i.pick_rank : 9);
  const bucket = (i: Item) => {
    if (i.due_date && i.due_date < day) return 0;
    if (i.due_date === day) return 1;
    if (i.work) return 2;
    return 3;
  };
  return [...open]
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        bucket(a) - bucket(b) ||
        (a.due_date ?? "9999-99-99").localeCompare(b.due_date ?? "9999-99-99") ||
        (a.due_time ?? "99:99").localeCompare(b.due_time ?? "99:99") ||
        a.created_at.localeCompare(b.created_at),
    )
    .slice(0, limit)
    .map((i) => i.id);
}

/** Resolve ordered Up next items from saved IDs (falling back to deterministic top 4). */
export function resolveUpNextItems(items: Item[], upNextIds: string[] | undefined, day: string): Item[] {
  const byId = new Map(items.filter((i) => isListed(i)).map((i) => [i.id, i]));
  const picked: Item[] = [];
  for (const id of upNextIds ?? []) {
    const hit = byId.get(id);
    if (hit && !picked.some((p) => p.id === hit.id)) picked.push(hit);
    if (picked.length >= MAX_UP_NEXT) break;
  }
  if (picked.length > 0) return picked;
  return fallbackUpNextIds(items, day)
    .map((id) => byId.get(id))
    .filter((x): x is Item => Boolean(x));
}

export function UpNextList({
  items,
  upNextIds,
  day,
  onUpNextChange,
  variant = "light",
}: {
  items: Item[];
  upNextIds?: string[];
  day: string;
  onUpNextChange?: (nextIds: string[]) => void;
  variant?: "light" | "dark";
}) {
  const [swappingIndex, setSwappingIndex] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [doneIds, setDoneIds] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);

  const shown = useMemo(() => resolveUpNextItems(items, upNextIds, day), [items, upNextIds, day]);
  const shownIds = useMemo(() => new Set(shown.map((i) => i.id)), [shown]);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((i) => isListed(i) && !i.parent_id && !shownIds.has(i.id))
      .filter((i) => !q || i.title.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          (a.due_date ?? "9999-99-99").localeCompare(b.due_date ?? "9999-99-99") ||
          a.created_at.localeCompare(b.created_at),
      );
  }, [items, shownIds, query]);

  async function finish(item: Item) {
    setDoneIds((prev) => new Set(prev).add(item.id));
    try {
      await completeItem(item.id);
    } catch {
      setDoneIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  }

  async function swapSlot(slotIndex: number, replacement: Item) {
    const nextIds = shown.map((item, idx) => (idx === slotIndex ? replacement.id : item.id)).slice(0, MAX_UP_NEXT);
    setSaving(true);
    setSwappingIndex(null);
    setQuery("");
    onUpNextChange?.(nextIds);
    try {
      await saveCheckin(day, { up_next_ids: nextIds });
    } finally {
      setSaving(false);
    }
  }

  const isDark = variant === "dark";
  const shellClass = isDark
    ? "rounded-[22px] border border-white/15 bg-white/10 p-5 text-white backdrop-blur-sm"
    : "rounded-[22px] border border-line bg-white p-5 text-navy";

  return (
    <section aria-label="Up next" className={shellClass}>
      <div className="flex items-center justify-between gap-2">
        <h3 className={`text-[18px] font-bold tracking-[-0.01em] ${isDark ? "text-white" : "text-navy"}`}>Up next</h3>
        <span className={`text-xs font-semibold ${isDark ? "text-white/75" : "text-muted"}`}>
          {shown.length} {shown.length === 1 ? "task" : "tasks"}
        </span>
      </div>

      {shown.length === 0 ? (
        <p className={`mt-3 text-sm ${isDark ? "text-white/75" : "text-muted"}`}>
          No open tasks queued right now. Add one from Today or Ask Helm when you&apos;re ready.
        </p>
      ) : (
        <ul className="mt-3.5 space-y-3">
          {shown.map((item, idx) => {
            const done = doneIds.has(item.id) || Boolean(item.done_at);
            const isSwapping = swappingIndex === idx;
            return (
              <li key={item.id} className="space-y-2">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label={`Complete ${item.title}`}
                    disabled={done}
                    onClick={() => void finish(item)}
                    className={`grid size-6 shrink-0 place-items-center rounded-full border-[1.5px] transition-colors ${
                      done
                        ? "border-primary bg-primary text-white"
                        : isDark
                          ? "border-white/50 hover:border-white"
                          : "border-[#9FB2C7] hover:border-primary"
                    }`}
                  >
                    {done && <Check className="size-3.5 stroke-[2.5]" aria-hidden="true" />}
                  </button>
                  <span
                    className={`min-w-0 flex-1 text-[15px] font-medium leading-snug ${
                      done ? "line-through opacity-55" : isDark ? "text-white" : "text-navy"
                    }`}
                  >
                    {item.title}
                  </span>
                  <button
                    type="button"
                    disabled={saving}
                    aria-expanded={isSwapping}
                    aria-label={`Swap ${item.title}`}
                    onClick={() => {
                      setSwappingIndex(isSwapping ? null : idx);
                      setQuery("");
                    }}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                      isDark
                        ? isSwapping
                          ? "bg-white text-navy"
                          : "bg-white/15 text-white hover:bg-white/25"
                        : isSwapping
                          ? "bg-primary text-white"
                          : "bg-primary-soft text-primary hover:bg-[#D8EAFC]"
                    }`}
                  >
                    <ArrowLeftRight className="size-3.5" aria-hidden="true" />
                    Swap
                  </button>
                </div>

                {isSwapping && (
                  <div
                    role="region"
                    aria-label={`Choose replacement for ${item.title}`}
                    className={`rounded-2xl border p-3 ${
                      isDark ? "border-white/15 bg-[#0D2746] text-white" : "border-line bg-bg text-navy"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className={`text-xs font-semibold ${isDark ? "text-white/80" : "text-muted"}`}>
                        Replace with another open task
                      </p>
                      <button
                        type="button"
                        aria-label="Cancel swap"
                        onClick={() => setSwappingIndex(null)}
                        className={`grid size-7 place-items-center rounded-full ${
                          isDark ? "text-white/70 hover:bg-white/10" : "text-muted hover:bg-white"
                        }`}
                      >
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    </div>

                    {items.filter((i) => isListed(i) && !i.parent_id && !shownIds.has(i.id)).length > 5 && (
                      <label className="relative mt-2 block">
                        <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
                        <input
                          type="search"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="Filter tasks..."
                          aria-label="Filter replacement tasks"
                          className={`h-9 w-full rounded-xl border pl-8 pr-3 text-base outline-none md:text-sm ${
                            isDark
                              ? "border-white/20 bg-white/10 text-white placeholder:text-white/55 focus:border-white/60"
                              : "border-line bg-white text-navy placeholder:text-muted focus:border-primary"
                          }`}
                        />
                      </label>
                    )}

                    {candidates.length === 0 ? (
                      <p className={`mt-2 text-xs ${isDark ? "text-white/70" : "text-muted"}`}>
                        No other open tasks available to swap in.
                      </p>
                    ) : (
                      <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto">
                        {candidates.slice(0, 12).map((cand) => (
                          <li key={cand.id}>
                            <button
                              type="button"
                              onClick={() => void swapSlot(idx, cand)}
                              className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${
                                isDark
                                  ? "bg-white/5 text-white hover:bg-white/15"
                                  : "bg-white text-navy hover:bg-primary-soft hover:text-primary"
                              }`}
                            >
                              <span className="min-w-0 flex-1 truncate">{cand.title}</span>
                              {cand.due_date && (
                                <span className={`shrink-0 text-[11px] ${isDark ? "text-white/60" : "text-muted"}`}>
                                  {cand.due_date === day ? "Today" : cand.due_date}
                                </span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
