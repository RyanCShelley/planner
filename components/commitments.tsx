"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";
import { HelmWheel } from "@/components/ui/helm-working";
import { addDays, nextMonday, today, weekStart } from "@/lib/dates";
import { db, mutate } from "@/lib/data";
import { findCommitments, type Commitment } from "@/lib/integrations";
import { INBOX_WHEN, inWeek, onDate, type When } from "@/lib/when";

const WHEN_LABEL: Record<NonNullable<Commitment["when"]>, string> = { today: "Today", tomorrow: "Tomorrow", week: "This week", next_week: "Next week" };

function whenPatch(w: Commitment["when"]): When {
  const t = today();
  if (w === "today") return onDate(t);
  if (w === "tomorrow") return onDate(addDays(t, 1));
  if (w === "week") return inWeek(weekStart(t));
  if (w === "next_week") return inWeek(nextMonday(t));
  return INBOX_WHEN;
}

/** Helm lists the commitments in a coaching entry; only the ones he ticks become tasks. */
export function Commitments({ text, areaId }: { text: string; areaId: string | null }) {
  const [found, setFound] = useState<Commitment[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(0);

  async function find() {
    setBusy(true);
    setAdded(0);
    try {
      const list = await findCommitments(text);
      setFound(list);
      setPicked(new Set(list.map((_, i) => i)));
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (!found) return;
    const rows = found.filter((_, i) => picked.has(i)).map((c) => ({ title: c.title, area_id: areaId, ...whenPatch(c.when) }));
    if (await mutate(db().from("items").insert(rows))) {
      setAdded(rows.length);
      setFound(null);
    }
  }

  return (
    <section aria-label="Commitments" className="mt-6 rounded-xl border border-line bg-white p-4">
      <div className="flex items-center gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted">Commitments</h3>
        {found && <span className="rounded bg-success-bg px-1.5 py-0.5 text-[11px] font-semibold text-success">Helm found {found.length}</span>}
        <button type="button" onClick={() => void find()} disabled={busy || !text}
          className="ml-auto inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line px-3 text-xs font-semibold text-navy disabled:opacity-50">
          {busy ? <HelmWheel /> : <Sparkles className="size-3.5 text-primary" aria-hidden="true" />}{found ? "Find again" : "Find commitments"}
        </button>
      </div>
      {added > 0 && <p role="status" className="mt-2 text-sm text-success">✓ Added {added} to Tasks</p>}
      {found && found.length === 0 && <p className="mt-2 text-sm text-muted">Helm didn&apos;t find any commitments.</p>}
      {found && found.length > 0 && (
        <>
          <ul className="mt-2 space-y-1.5">
            {found.map((c, i) => (
              <li key={i}>
                <label className="flex min-h-10 items-center gap-3 rounded-lg border border-line px-3">
                  <input type="checkbox" checked={picked.has(i)} aria-label={c.title} className="size-4 accent-[var(--primary)]"
                    onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
                  <span className="flex-1 text-sm text-navy">{c.title}</span>
                  <span className={`text-xs font-medium ${c.when ? "text-primary" : "text-muted"}`}>{c.when ? WHEN_LABEL[c.when] : "No date"}</span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void add()} disabled={!picked.size}
            className="mt-3 min-h-9 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50">
            Add {picked.size} to Tasks
          </button>
        </>
      )}
    </section>
  );
}
