"use client";

// Picks an area or role icon: search line icons and emoji by keyword, or type or paste any emoji.
import { useState } from "react";
import { Search } from "lucide-react";
import { AreaIcon } from "@/lib/icons";
import { EMOJI, ICON_GROUPS, emojiIn, searchIcons, type IconChoice } from "@/lib/icon-catalog";

export function IconPicker({ value, color, label, onPick }: {
  value: string;
  color?: string;
  label: string;
  onPick: (icon: string) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const typed = emojiIn(q);
  const found = q && !typed ? searchIcons(q) : null;

  const cell = (c: IconChoice) => (
    <button key={c.key} type="button" aria-label={c.label} title={c.label} aria-pressed={value === c.key}
      onClick={() => onPick(c.key)}
      className={`grid aspect-square place-items-center rounded-lg ${value === c.key ? "bg-surface-muted ring-1 ring-primary/40" : "hover:bg-surface-muted/60"}`}>
      <AreaIcon icon={c.key} color={color} className="size-5" />
    </button>
  );
  const grid = (cs: IconChoice[]) => (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))] gap-1">{cs.map(cell)}</div>
  );
  const heading = (name: string) => <h3 className="px-0.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted">{name}</h3>;

  return (
    <div role="group" aria-label={label} className="space-y-2">
      <label className="flex items-center gap-2 rounded-[var(--radius-control)] border border-line bg-white px-2.5 py-1.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/25">
        <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search icons"
          placeholder="Search, or type an emoji"
          style={{ outline: "none" }} /* the box around it shows focus */
          className="min-w-0 flex-1 bg-transparent text-base text-text sm:text-sm" />
      </label>
      <div className="max-h-72 overflow-y-auto pr-1">
        {typed ? (
          <button type="button" onClick={() => onPick(typed)} aria-label={`Use ${typed}`}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-text hover:bg-surface-muted">
            <AreaIcon icon={typed} className="size-6" /> Use this emoji
          </button>
        ) : found ? (
          found.icons.length + found.emoji.length === 0 ? (
            <p className="px-1 py-2 text-xs text-muted">Nothing matches &ldquo;{q}&rdquo;. You can type or paste any emoji instead.</p>
          ) : (
            <>
              {found.icons.length > 0 && <>{heading("Icons")}{grid(found.icons)}</>}
              {found.emoji.length > 0 && <>{heading("Emoji")}{grid(found.emoji)}</>}
            </>
          )
        ) : (
          <>
            {ICON_GROUPS.map((g) => <div key={g.name}>{heading(g.name)}{grid(g.icons)}</div>)}
            {heading("Emoji")}{grid(EMOJI)}
          </>
        )}
      </div>
    </div>
  );
}
