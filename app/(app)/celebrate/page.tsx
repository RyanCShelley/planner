"use client";

import { useEffect, useState } from "react";
import { Plus, Star, X } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { NEEDS, needInfo, type Need, type Size } from "@/lib/celebrate";
import { saveUserSettings, useUserSettings } from "@/lib/data";
import { addReset, archiveReset, openResets, RESET_KINDS, updateReset, useResets, type Reset, type ResetKind } from "@/lib/resets";
import { addCelebration, addManualWin, archiveCelebration, openCelebration, updateCelebration, useCelebrations, useWins, type Celebration, type Win } from "@/lib/celebrations";

const SIZES: Size[] = ["S", "M", "L"];
const KIND_LABEL: Record<Win["kind"], string> = { three: "Today's top 3", streak: "Streak", milestone: "Milestone", project: "Project", goal: "Goal", daily: "Daily review" };

export default function CelebratePage() {
  const [tab, setTab] = useState<"menu" | "wins" | "resets">("menu");
  const { wins } = useWins();
  const [addingWin, setAddingWin] = useState(false);
  const [winDraft, setWinDraft] = useState("");
  // "Edit my resets" links here with ?tab=resets.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "wins" || t === "resets") setTab(t);
  }, []);

  const latestWin = wins[0] ?? null;

  async function submitWin(e: React.FormEvent) {
    e.preventDefault();
    if (!winDraft.trim()) return;
    if (await addManualWin(winDraft)) {
      setWinDraft("");
      setAddingWin(false);
      setTab("wins");
    }
  }

  return (
    <div className="mx-auto max-w-[1280px] space-y-5 pb-12">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-navy md:text-[34px]">Celebrate</h1>
          <p className="mt-1 text-sm text-muted">A place to keep the wins</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setAddingWin((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-soft px-3.5 text-xs font-semibold text-primary hover:bg-[#D8EAFC]"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            Add a win
          </button>
          <Segmented label="Show" value={tab} onChange={setTab} options={[["menu", "Celebrations"], ["wins", "Wins"], ["resets", "Resets"]] as const} />
        </div>
      </header>

      {/* Hero: Today's / latest win */}
      <section
        aria-label="Latest win"
        className="relative overflow-hidden rounded-[24px] px-6 py-6 text-white shadow-[0_12px_32px_rgba(16,35,55,0.14)] md:px-7 md:py-7"
        style={{ background: "linear-gradient(125deg, #0D3566 0%, #071F3A 55%, #041326 100%)" }}
      >
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#9CCFFF]">
          <Star className="size-3.5" aria-hidden="true" />
          <span>{latestWin ? "Latest win" : "Today's win"}</span>
        </div>
        <p className="mt-2.5 max-w-2xl text-[22px] font-bold leading-snug tracking-[-0.02em] text-white md:text-[28px]">
          {latestWin ? latestWin.title : "Log a win from today, big or small."}
        </p>
        <p className="mt-1.5 text-xs text-white/75">
          {latestWin ? `From ${KIND_LABEL[latestWin.kind]}` : "Wins from Daily review, streaks, milestones, and projects gather here."}
        </p>

        {addingWin && (
          <form onSubmit={(e) => void submitWin(e)} className="mt-4 flex flex-wrap items-center gap-2">
            <input
              autoFocus
              value={winDraft}
              onChange={(e) => setWinDraft(e.target.value)}
              maxLength={300}
              aria-label="Add a win"
              placeholder="What went well today?"
              className="h-10 min-w-0 flex-1 rounded-full border border-white/20 bg-white/10 px-4 text-sm text-white placeholder:text-white/60 outline-none focus:border-white/50 focus:bg-white/15"
            />
            <button
              type="submit"
              disabled={!winDraft.trim()}
              className="h-10 rounded-full bg-white px-4 text-xs font-bold text-navy disabled:opacity-40"
            >
              Save win
            </button>
            <button
              type="button"
              onClick={() => { setAddingWin(false); setWinDraft(""); }}
              className="h-10 rounded-full border border-white/25 px-3.5 text-xs font-medium text-white/80"
            >
              Cancel
            </button>
          </form>
        )}
      </section>

      {tab === "menu" ? <Menu /> : tab === "wins" ? <Wins /> : <Resets />}
    </div>
  );
}

function NeedTag({ need }: { need: Need }) {
  const n = needInfo(need);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold"
      style={{ background: `color-mix(in srgb, ${n.color} 13%, white)`, color: `color-mix(in srgb, ${n.color} 72%, #0B2436)` }}>
      <i className="size-2 rounded-full" style={{ background: n.color }} />{n.label}
    </span>
  );
}

function Menu() {
  const { celebrations, loading } = useCelebrations();
  // Draw the cards once their items are in: empty cards that then grow push the whole page down.
  if (loading) return <div aria-busy="true" className="min-h-[30rem]" />;
  return (
    <div className="flex flex-col gap-5 lg:flex-row">
      <div className="min-w-0 flex-1">
        <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {NEEDS.map((n) => (
            <NeedCard key={n.key} need={n.key} items={celebrations.filter((c) => c.need === n.key)} loading={loading} />
          ))}
        </div>
        <p className="mt-3 text-xs text-muted">
          Size: <b>S</b> fits a discipline streak, <b>M</b> a milestone, <b>L</b> a finished project or goal. Helm offers items that match the size of the win, starting with the need you&apos;ve fed least.
        </p>
      </div>
      <aside className="w-full shrink-0 lg:w-[340px]">
        <div className="rounded-[20px] border border-line bg-white p-4 shadow-[0_1px_3px_rgba(16,35,55,0.03)]">
          <h2 className="text-base font-bold text-navy">Celebrate at</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {[["Today's top 3 done", "Animation"], ["Discipline streak 7 / 30 / 100", "Card · S"], ["Milestone done", "Card · M"], ["Project or goal done", "Recap · L"]].map(([what, how]) => (
              <li key={what} className="flex min-h-10 items-center justify-between gap-3">
                <span>{what}</span><span className="rounded-md bg-surface-muted px-2 py-0.5 text-xs font-medium text-muted">{how}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">Pick &ldquo;Later&rdquo; on a card and the win waits for you under Wins.</p>
        </div>
        <NeedsCheckin />
      </aside>
    </div>
  );
}

function NeedCard({ need, items, loading }: { need: Need; items: Celebration[]; loading: boolean }) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [size, setSize] = useState<Size>("M");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (await addCelebration(title, need, size)) { setTitle(""); setAdding(false); }
  };
  return (
    <section aria-label={needInfo(need).label} className="rounded-[20px] border border-line bg-white px-4 py-3.5 shadow-[0_1px_3px_rgba(16,35,55,0.03)]">
      <NeedTag need={need} />
      <ul className="mt-1.5">
        {items.map((c) => <MenuRow key={c.id} c={c} />)}
        {!loading && !items.length && <li className="py-2 text-sm text-muted">Nothing here yet.</li>}
      </ul>
      {adding ? (
        <form onSubmit={save} className="mt-2 flex items-center gap-2">
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} aria-label={`New ${needInfo(need).label} celebration`}
            placeholder="A celebration…" className="h-9 min-w-0 flex-1 rounded-[var(--radius-control)] border border-line px-2.5 text-sm" />
          <SizePick value={size} onChange={setSize} />
          <Button type="submit" size="sm">Add</Button>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-primary">
          <Plus className="size-3.5" aria-hidden="true" />Add
        </button>
      )}
    </section>
  );
}

function SizePick({ value, onChange, label = "Size" }: { value: Size; onChange: (s: Size) => void; label?: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Size)}
      className="h-8 rounded-md border border-line bg-surface-muted px-1.5 text-xs font-semibold text-muted">
      {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}

function MenuRow({ c }: { c: Celebration }) {
  const [title, setTitle] = useState(c.title);
  return (
    <li className="group flex min-h-10 items-center gap-2 border-t border-line first:border-t-0">
      <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} aria-label="Celebration"
        onBlur={() => { const t = title.trim(); if (t && t !== c.title) void updateCelebration(c.id, { title: t }); else setTitle(c.title); }}
        className="h-9 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 text-sm hover:border-line focus:border-line" />
      <SizePick value={c.size} onChange={(size) => void updateCelebration(c.id, { size })} label={`Size of ${c.title}`} />
      <button type="button" aria-label={`Remove ${c.title}`} onClick={() => void archiveCelebration(c.id)}
        className="grid size-8 place-items-center rounded-md text-muted opacity-60 hover:bg-surface-muted hover:text-navy group-hover:opacity-100">
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </li>
  );
}

function Wins() {
  const { wins, loading } = useWins();
  const { celebrations } = useCelebrations();
  const titleOf = (id: string | null) => celebrations.find((c) => c.id === id)?.title;
  if (!loading && !wins.length) {
    return (
      <div className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-white p-6 text-sm text-muted">
        <p className="font-semibold text-navy">No wins logged yet.</p>
        <p className="mt-1">Finish Today&apos;s top 3, a milestone, a project, or hit a 7-day streak, and it shows up here.</p>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-line rounded-[20px] border border-line bg-white shadow-[0_1px_3px_rgba(16,35,55,0.03)]">
      {wins.map((w) => (
        <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
          <span className="w-20 shrink-0 text-xs text-muted">{new Date(w.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
          <span className="rounded-md bg-idea-bg px-2 py-0.5 text-xs font-medium text-idea">{KIND_LABEL[w.kind]}</span>
          <span className="min-w-0 flex-1 text-sm font-medium text-navy">{w.title}</span>
          {w.kind === "three" ? null : w.celebrated_at ? (
            <span className="flex items-center gap-2 text-sm text-muted">{titleOf(w.celebration_id) ?? "Celebrated"}{w.need && <NeedTag need={w.need} />}</span>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => openCelebration(w)}>Pick a celebration</Button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The Sunday 8 PM check-in toward the least-fed need, with its off switch. */
function NeedsCheckin() {
  const settings = useUserSettings();
  const on = settings?.needs_push ?? true;
  return (
    <div className="mt-3.5 rounded-[var(--radius-card)] border border-line bg-white p-4">
      <label className="flex items-start justify-between gap-3">
        <span>
          <span className="block text-base font-bold text-navy">Sunday needs check-in</span>
          <span className="mt-0.5 block text-xs text-muted">Sundays at 8 PM, a nudge toward the need you&apos;ve fed least, if one has gone two weeks without a celebration.</span>
        </span>
        <input type="checkbox" role="switch" aria-label="Sunday needs check-in" checked={on}
          onChange={(e) => void saveUserSettings({ needs_push: e.target.checked })} className="mt-1 size-5 shrink-0 accent-[var(--primary)]" />
      </label>
    </div>
  );
}

const MINUTES = [1, 2, 5, 10, 15, 20, 30];

function MinutesPick({ value, onChange, label }: { value: number; onChange: (m: number) => void; label: string }) {
  const opts = MINUTES.includes(value) ? MINUTES : [...MINUTES, value].sort((a, b) => a - b);
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}
      className="h-8 rounded-md border border-line bg-surface-muted px-1.5 text-xs font-semibold text-muted">
      {opts.map((m) => <option key={m} value={m}>{m} min</option>)}
    </select>
  );
}

/** "What do I need?" resets: private, not wins. Edited and opened here (the header button was removed, Dec 16). */
function Resets() {
  const { resets, loading } = useResets();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Restorative, not anesthetic. Using one is private: nothing is logged.</p>
        <Button variant="secondary" onClick={openResets}>What do I need?</Button>
      </div>
      <div className="grid gap-3.5 md:grid-cols-2">
        {RESET_KINDS.map((k) => <ResetCard key={k.key} kind={k.key} items={resets.filter((r) => r.kind === k.key)} loading={loading} />)}
      </div>
    </div>
  );
}

function ResetCard({ kind, items, loading }: { kind: ResetKind; items: Reset[]; loading: boolean }) {
  const k = RESET_KINDS.find((x) => x.key === kind)!;
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState(5);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (await addReset(kind, title, minutes)) { setTitle(""); setMinutes(5); setAdding(false); }
  };
  return (
    <section aria-label={k.label} className="rounded-[var(--radius-card)] border border-line bg-white px-4 py-3.5">
      <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold"
        style={{ background: `color-mix(in srgb, ${k.color} 13%, white)`, color: `color-mix(in srgb, ${k.color} 72%, #0B2436)` }}>
        <i className="size-2 rounded-full" style={{ background: k.color }} />{k.label}
      </span>
      <ul className="mt-1.5">
        {items.map((r) => <ResetRow key={r.id} r={r} />)}
        {!loading && !items.length && <li className="py-2 text-sm text-muted">Nothing here yet.</li>}
      </ul>
      {adding ? (
        <form onSubmit={save} className="mt-2 flex items-center gap-2">
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-label={`New ${k.label} reset`}
            placeholder="A reset…" className="h-9 min-w-0 flex-1 rounded-[var(--radius-control)] border border-line px-2.5 text-sm" />
          <MinutesPick value={minutes} onChange={setMinutes} label="Minutes" />
          <Button type="submit" size="sm">Add</Button>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-primary">
          <Plus className="size-3.5" aria-hidden="true" />Add
        </button>
      )}
    </section>
  );
}

function ResetRow({ r }: { r: Reset }) {
  const [title, setTitle] = useState(r.title);
  return (
    <li className="group flex min-h-10 items-center gap-2 border-t border-line first:border-t-0">
      <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-label="Reset"
        onBlur={() => { const t = title.trim(); if (t && t !== r.title) void updateReset(r.id, { title: t }); else setTitle(r.title); }}
        className="h-9 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 text-sm hover:border-line focus:border-line" />
      <MinutesPick value={r.minutes} onChange={(minutes) => void updateReset(r.id, { minutes })} label={`Minutes for ${r.title}`} />
      <button type="button" aria-label={`Remove ${r.title}`} onClick={() => void archiveReset(r.id)}
        className="grid size-8 place-items-center rounded-md text-muted opacity-60 hover:bg-surface-muted hover:text-navy group-hover:opacity-100">
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </li>
  );
}
