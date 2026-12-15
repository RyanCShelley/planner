"use client";

// Life Plan > Deck: the cards the morning stack draws from, and his values. Helm drafts both from the Mission &
// Resolutions and Financial Focus documents; he keeps, edits or removes each.

import { useState } from "react";
import { Heart, Play, Plus, Trash2 } from "lucide-react";
import { db, mutate, showError, useDeckCards, useLifeValues } from "@/lib/data";
import { draftDeck, type DeckDraft } from "@/lib/integrations";
import { RESOLUTIONS_PER_DAY } from "@/lib/deck";
import type { DeckCard } from "@/lib/types";
import { EditText } from "./plan-ui";
import { HelmWheel } from "./ui/helm-working";
import { DeckPlayer, useDeckToday } from "./life-deck";

const KINDS: { kind: DeckCard["kind"]; label: string; note: string }[] = [
  { kind: "mission", label: "Mission", note: "One a day, first." },
  { kind: "resolution", label: "Resolutions", note: `${RESOLUTIONS_PER_DAY} a day, rotating: the ones you saw longest ago come next.` },
  { kind: "financial", label: "Financial Focus", note: "One a day." },
];

export function DeckEditor() {
  useDeckToday(); // seeds his values the first time
  const { cards } = useDeckCards();
  const { values } = useLifeValues();
  const [drafting, setDrafting] = useState(false);
  const [draft, setDraft] = useState<DeckDraft | null>(null);
  const [playing, setPlaying] = useState(false);
  const field = "w-full rounded bg-transparent px-1 py-0.5 outline-none focus:ring-1 focus:ring-[var(--primary)]";

  async function runDraft() {
    setDrafting(true);
    try { setDraft(await draftDeck()); } catch { /* error shown */ }
    setDrafting(false);
  }

  // Using a draft replaces the cards (lines you ♥'d stay) and fills value lines you haven't written.
  async function useDraft() {
    if (!draft) return;
    const keep = cards.filter((c) => c.saved_at).map((c) => c.body.toLowerCase());
    const fresh = draft.cards.filter((c) => !keep.includes(c.body.toLowerCase()));
    const unsaved = cards.filter((c) => !c.saved_at).map((c) => c.id);
    if (unsaved.length && !(await mutate(db().from("deck_cards").delete().in("id", unsaved)))) return;
    const rows = fresh.map((c, n) => ({ ...c, sort: n + 1 }));
    if (rows.length && !(await mutate(db().from("deck_cards").insert(rows)))) return;
    for (const v of draft.values) {
      const row = values.find((x) => x.name === v.name && !x.looks_like.trim());
      if (row) await mutate(db().from("life_values").update({ looks_like: v.looks_like }).eq("id", row.id));
    }
    setDraft(null);
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-white p-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--navy)]">Your daily stack</p>
          <p className="text-xs text-[var(--muted)]">About a minute: one mission card, today&apos;s value, {RESOLUTIONS_PER_DAY} resolutions, one Financial Focus card and your core four.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void runDraft()} disabled={drafting}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 text-xs font-semibold text-[var(--navy)] hover:border-[var(--primary)] disabled:opacity-60">
            {drafting ? <><HelmWheel /> Reading your documents…</> : cards.length ? "Redraft from my documents" : "Draft cards from my documents"}
          </button>
          {cards.length > 0 && (
            <button type="button" onClick={() => setPlaying(true)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 text-xs font-semibold text-white">
              <Play className="size-3.5" aria-hidden="true" />Play
            </button>
          )}
        </div>
      </div>

      {draft && (
        <section aria-label="Helm's draft" className="rounded-2xl border border-dashed border-[var(--primary)]/60 bg-[var(--primary-soft)]/40 p-4">
          <p className="text-xs font-bold text-[var(--primary)]">Helm&apos;s draft: {draft.cards.length} cards{draft.values.length ? `, ${draft.values.length} value lines` : ""}</p>
          <ul className="mt-2 max-h-80 space-y-1.5 overflow-y-auto text-sm text-[var(--navy)]">
            {draft.cards.map((c, n) => (
              <li key={n} className="rounded-lg bg-white px-3 py-2">
                <span className="mr-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">{KINDS.find((k) => k.kind === c.kind)?.label}</span>
                {c.title && <b>{c.title}: </b>}{c.body}
              </li>
            ))}
            {draft.values.map((v) => (
              <li key={v.name} className="rounded-lg bg-white px-3 py-2"><span className="mr-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Value</span><b>{v.name}: </b>{v.looks_like}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[var(--muted)]">Using it replaces your cards (lines you ♥&apos;d stay) and fills value lines you haven&apos;t written. You can edit everything after.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void useDraft()} className="min-h-9 rounded-lg bg-[var(--primary)] px-3 text-xs font-semibold text-white">Use these cards</button>
            <button type="button" onClick={() => setDraft(null)} className="min-h-9 rounded-lg border border-[var(--line)] px-3 text-xs font-semibold text-[var(--navy)]">Discard</button>
          </div>
        </section>
      )}

      <section aria-labelledby="deck-values" className="rounded-2xl border border-[var(--line)] bg-white p-4">
        <h2 id="deck-values" className="text-xs font-bold uppercase tracking-wider text-[var(--navy)]">Values <span className="font-medium normal-case tracking-normal text-[var(--muted)]">· One a day in the stack; you can switch it there</span></h2>
        <ul className="mt-2 divide-y divide-[var(--line)]">
          {values.map((v) => (
            <li key={v.id} className="grid gap-1 py-2 sm:grid-cols-[150px_1fr] sm:items-center">
              <EditText value={v.name} label={`Value ${v.name}`} onSave={(t) => t.trim() && void mutate(db().from("life_values").update({ name: t.trim().slice(0, 40) }).eq("id", v.id))}
                className={`${field} text-sm font-semibold text-[var(--navy)]`} />
              <EditText value={v.looks_like} label={`What ${v.name} looks like`} placeholder="What living it looks like on an ordinary day"
                onSave={(t) => void mutate(db().from("life_values").update({ looks_like: t.trim().slice(0, 200) }).eq("id", v.id))}
                className={`${field} text-sm text-[var(--muted)]`} />
            </li>
          ))}
        </ul>
      </section>

      {KINDS.map(({ kind, label, note }) => (
        <CardList key={kind} kind={kind} label={label} note={note} cards={cards.filter((c) => c.kind === kind).sort((a, b) => a.sort - b.sort)} />
      ))}

      <DeckPlayer open={playing} onClose={() => setPlaying(false)} />
    </section>
  );
}

function CardList({ kind, label, note, cards }: { kind: DeckCard["kind"]; label: string; note: string; cards: DeckCard[] }) {
  const [text, setText] = useState("");
  const field = "w-full rounded bg-transparent px-1 py-0.5 outline-none focus:ring-1 focus:ring-[var(--primary)]";
  async function add() {
    const body = text.trim().slice(0, 400);
    if (!body) return;
    if (await mutate(db().from("deck_cards").insert({ kind, body, sort: (cards.at(-1)?.sort ?? 0) + 1 }))) setText("");
  }
  return (
    <section aria-label={label} className="rounded-2xl border border-[var(--line)] bg-white p-4">
      <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--navy)]">{label} <span className="font-medium normal-case tracking-normal text-[var(--muted)]">· {note}</span></h2>
      <ul className="mt-2 divide-y divide-[var(--line)]">
        {cards.map((c) => (
          <li key={c.id} className="flex items-start gap-2 py-2">
            <div className="min-w-0 flex-1">
              <EditText value={c.title} label={`Card title ${c.body.slice(0, 30)}`} placeholder="Title (optional)"
                onSave={(t) => void mutate(db().from("deck_cards").update({ title: t.trim().slice(0, 80) }).eq("id", c.id))}
                className={`${field} text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]`} />
              <EditText value={c.body} label={`Card ${c.body.slice(0, 30)}`} wrap
                onSave={(t) => t.trim() ? void mutate(db().from("deck_cards").update({ body: t.trim().slice(0, 400) }).eq("id", c.id)) : showError("A card needs some words.")}
                className={`${field} resize-none text-sm leading-5 text-[var(--navy)]`} />
            </div>
            {c.saved_at && <Heart className="mt-1.5 size-4 shrink-0 text-[var(--danger)]" fill="currentColor" aria-label="Saved line" />}
            <button type="button" onClick={() => void mutate(db().from("deck_cards").delete().eq("id", c.id))} aria-label={`Remove card ${c.body.slice(0, 30)}`}
              className="grid size-8 shrink-0 place-items-center rounded-md text-[var(--muted)] hover:text-[var(--danger)]"><Trash2 className="size-4" aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
      <form className="mt-1 flex items-center gap-2 border-t border-dashed border-[var(--line)] pt-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <Plus className="size-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={400} aria-label={`Add a ${label} card`} placeholder={`Add a ${label.toLowerCase()} card (25 words or fewer reads best)`}
          className="min-h-9 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[var(--primary)] md:text-sm" />
        {text.trim() && <button className="min-h-8 rounded-lg bg-[var(--primary)] px-3 text-xs font-medium text-white">Add</button>}
      </form>
    </section>
  );
}
