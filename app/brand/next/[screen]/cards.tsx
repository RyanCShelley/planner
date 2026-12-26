"use client";
// Prototype only. His words over a photo: how a card looks, how he reads them, and how he builds them.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Bebas_Neue, Libre_Baskerville, Oswald } from "next/font/google";
import { useRouter } from "next/navigation";
import { BookOpen, Heart, ImagePlus, Pencil, Plus, Share, Trash2, X } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { wash } from "./art";
import { CARDS, CHAPTERS, PHOTOS, type AreaKey, type CardData, type Lettering } from "./data";
import { Shell } from "./parts";
import { decksOf, useRitual } from "./ritual";

const thin = Oswald({ subsets: ["latin"], weight: "300" });
const bold = Bebas_Neue({ subsets: ["latin"], weight: "400" });
const book = Libre_Baskerville({ subsets: ["latin"], weight: "400" });
const TYPE: Record<Lettering, { name: string; cls: string; size: number; line: number }> = {
  thin: { name: "Slim", cls: thin.className, size: 1, line: 1.36 },
  bold: { name: "Strong", cls: `${bold.className} uppercase tracking-[0.01em]`, size: 1.2, line: 1.12 },
  book: { name: "Book", cls: book.className, size: 0.88, line: 1.42 },
  clean: { name: "Clean", cls: "font-bold tracking-[-0.025em]", size: 0.96, line: 1.16 },
};
const AREA_OF: Record<string, AreaKey> = { Faith: "faith", Fortitude: "fortitude", Family: "family", "Field & Function": "field" };

let store = CARDS;
const subs = new Set<() => void>();
const set = (next: CardData[]) => { store = next; subs.forEach((f) => f()); };
export const patchCard = (id: string, p: Partial<CardData>) => set(store.map((c) => (c.id === id ? { ...c, ...p } : c)));
export const addCards = (next: CardData[]) => set([...store, ...next]);
export const removeDeckCards = (deck: string) => set(store.filter((c) => c.deck !== deck));
/** Swap a card with its neighbour in the same deck. */
export const moveCard = (id: string, d: number) => { const c = store.find((x) => x.id === id)!; const mine = store.filter((x) => x.deck === c.deck); const other = mine[mine.indexOf(c) + d]; if (other) set(store.map((x) => (x === c ? other : x === other ? c : x))); };
export const useCards = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => store, () => CARDS);

/** The words get smaller as there are more of them. `unit` is the card's width in px. */
const fit = (words: string, unit: number, small: boolean) => unit * (small ? (words.length > 48 ? 0.108 : words.length > 28 ? 0.125 : 0.148) : words.length > 90 ? 0.066 : words.length > 48 ? 0.08 : 0.104);

export function Backdrop({ c }: { c: Pick<CardData, "photo" | "shade" | "chapter"> }) {
  const src = !c.photo ? wash(AREA_OF[c.chapter] ?? "general", 1) : c.photo.includes(":") ? c.photo : `/brand/cards/${c.photo}.jpg`;
  return (<>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt="" draggable={false} className="pointer-events-none absolute inset-0 -z-20 size-full object-cover" />
    <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: `rgba(5,11,20,${c.shade})` }} />
  </>);
}

export function Words({ c, unit, small = false, body = false }: { c: CardData; unit: number; small?: boolean; body?: boolean }) {
  const t = TYPE[c.type];
  const px = fit(c.words, unit, small) * t.size;
  return (
    <span className="block w-full text-center text-white [text-shadow:0_1px_14px_rgba(5,11,20,.55)]">
      <span className={`block [text-wrap:balance] ${t.cls}`} style={{ fontSize: px, lineHeight: t.line }}>{c.words || "Your words"}</span>
      {c.by && !small && <span className={`mt-[0.6em] block ${t.cls}`} style={{ fontSize: px * 0.6 }}>{c.by}</span>}
      {body && c.body && <span className="mx-auto mt-5 block max-w-[34ch] text-[16px] leading-relaxed text-white">{c.body}</span>}
    </span>
  );
}

/** Today: a small poster for each card he wants to see daily. No icons, no labels. */
export function CardStrip() {
  const cards = useCards().filter((c) => c.today);
  const [at, setAt] = useState<string | null>(null);
  return (
    <section aria-label="Your cards">
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 [scrollbar-width:none] xl:-mx-10 xl:px-10">
        {cards.map((c) => (
          <button key={c.id} type="button" onClick={() => setAt(c.id)} aria-label={c.words} className="relative isolate grid h-[212px] w-[138px] shrink-0 place-items-center overflow-hidden rounded-[20px] bg-navy px-3 transition-transform active:scale-[0.98] xl:h-[268px] xl:w-[176px]">
            <Backdrop c={c} /><span className="xl:hidden"><Words c={c} unit={138} small /></span><span className="hidden xl:block"><Words c={c} unit={176} small /></span>
          </button>
        ))}
      </div>
      {at && <Reader cards={cards} start={at} onClose={() => setAt(null)} />}
    </section>
  );
}

/** One card, the whole screen. Swipe or tap the edges to move. */
export function Reader({ cards, start, onClose }: { cards: CardData[]; start: string; onClose: () => void }) {
  const [i, setI] = useState(Math.max(0, cards.findIndex((c) => c.id === start)));
  const [edit, setEdit] = useState(false);
  const x = useRef<number | null>(null);
  const c = cards[Math.min(i, cards.length - 1)];
  const go = (d: number) => setI((n) => Math.max(0, Math.min(cards.length - 1, n + d)));
  useEffect(() => {
    if (edit) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => { if (!c) onClose(); });
  if (!c) return null;
  if (edit) return <CardEditor id={c.id} onClose={() => setEdit(false)} />;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#050B14]">
      <div role="dialog" aria-modal="true" aria-label={c.words} onPointerDown={(e) => { x.current = e.clientX; }}
        onPointerUp={(e) => { if (x.current === null) return; const d = e.clientX - x.current; x.current = null; if (Math.abs(d) > 40) go(d < 0 ? 1 : -1); }}
        style={{ touchAction: "pan-y" }} className="relative isolate flex h-dvh w-full select-none flex-col overflow-hidden text-white xl:h-[min(860px,94dvh)] xl:w-[480px] xl:rounded-[34px]">
        <Backdrop c={c} />
        <div className="flex items-center justify-between p-4">
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-11 place-items-center rounded-full bg-black/35"><X className="size-5" aria-hidden="true" /></button>
          <p className="text-[15px] font-semibold tabular-nums">{Math.min(i, cards.length - 1) + 1} of {cards.length}</p>
          <button type="button" aria-label="Edit this card" onClick={() => setEdit(true)} className="grid size-11 place-items-center rounded-full bg-black/35"><Pencil className="size-[18px]" aria-hidden="true" /></button>
        </div>
        <div className="grid flex-1 place-items-center px-7"><Words c={c} unit={390} body /></div>
        <div className="flex justify-center gap-10 pb-16">
          <button type="button" aria-label="Share" className="grid size-12 place-items-center"><Share className="size-7" strokeWidth={1.7} aria-hidden="true" /></button>
          <button type="button" aria-label="Love this one" aria-pressed={!!c.loved} onClick={() => patchCard(c.id, { loved: !c.loved })} className="grid size-12 place-items-center"><Heart className="size-7" strokeWidth={1.7} fill={c.loved ? "currentColor" : "none"} aria-hidden="true" /></button>
        </div>
        {i > 0 && <button type="button" aria-label="Previous card" onClick={() => go(-1)} className="absolute bottom-40 left-0 top-20 w-12" />}
        {i < cards.length - 1 && <button type="button" aria-label="Next card" onClick={() => go(1)} className="absolute bottom-40 right-0 top-20 w-12" />}
      </div>
    </div>
  );
}

/** Build a card: write on it, then pick the photo and the lettering. What he sees is what he gets. */
export function CardEditor({ id, onClose }: { id: string; onClose: () => void }) {
  const c = useCards().find((x) => x.id === id);
  const decks = decksOf(useRitual().steps);
  const file = useRef<HTMLInputElement>(null);
  const [own, setOwn] = useState<string[]>([]);
  if (!c) return null;
  const t = TYPE[c.type];
  const put = (p: Partial<CardData>) => patchCard(c.id, p);
  const px = fit(c.words || "Your words", 350, false) * t.size;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-white xl:grid xl:place-items-center xl:bg-navy/70" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Edit card" onClick={(e) => e.stopPropagation()} className="bg-white xl:grid xl:h-[min(820px,94dvh)] xl:w-[980px] xl:grid-cols-[440px_1fr] xl:overflow-hidden xl:rounded-[34px]">
        <div className="relative isolate flex min-h-[56dvh] flex-col justify-center overflow-hidden bg-navy px-5 py-16 text-white">
          <Backdrop c={c} />
          <button type="button" aria-label="Close" onClick={onClose} className="absolute left-4 top-4 grid size-11 place-items-center rounded-full bg-black/35 xl:hidden"><X className="size-5" aria-hidden="true" /></button>
          <textarea aria-label="Words on the card" value={c.words} onChange={(e) => put({ words: e.target.value.slice(0, 180) })} placeholder="Your words" rows={Math.max(2, Math.min(7, Math.ceil((c.words.length * px * (c.type === "bold" ? 0.4 : c.type === "thin" ? 0.42 : 0.56)) / 330)))}
            className={`w-full resize-none rounded-2xl bg-transparent p-2 text-center outline-none ring-white/60 [text-shadow:0_1px_14px_rgba(5,11,20,.55)] placeholder:text-white/70 focus:ring-2 ${t.cls}`} style={{ fontSize: px, lineHeight: t.line, fieldSizing: "content" } as React.CSSProperties} />
          <input aria-label="Who said it" value={c.by ?? ""} onChange={(e) => put({ by: e.target.value })} placeholder="Verse or name" className="mx-auto mt-1 h-11 w-[220px] rounded-xl bg-transparent text-center text-base outline-none ring-white/60 placeholder:text-white/70 focus:ring-2" />
        </div>
        <div className="p-5 pb-8 xl:overflow-y-auto xl:p-7">
          <h2 className="mb-2.5 text-[15px] font-bold">Photo</h2>
          <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] xl:mx-0 xl:grid xl:grid-cols-6 xl:overflow-visible xl:px-0">
            <button type="button" onClick={() => file.current?.click()} aria-label="Use your own photo" className="grid h-[104px] w-[70px] shrink-0 place-items-center rounded-xl bg-primary-soft text-primary xl:w-auto"><ImagePlus className="size-6" aria-hidden="true" /></button>
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const url = URL.createObjectURL(f); setOwn([url, ...own]); put({ photo: url }); }} />
            {[...own, ...PHOTOS, null].map((p) => (
              <button key={p ?? "none"} type="button" aria-label={p ? (p.includes(":") ? "Your photo" : `Photo: ${p.replace("-", " ")}`) : "Gradient"} aria-pressed={c.photo === p} onClick={() => put({ photo: p })} className={`relative isolate h-[104px] w-[70px] shrink-0 overflow-hidden rounded-xl xl:w-auto ${c.photo === p ? "ring-[3px] ring-primary ring-offset-2" : ""}`}><Backdrop c={{ photo: p, shade: 0, chapter: c.chapter }} /></button>
            ))}
          </div>
          <label className="mt-4 flex items-center gap-4 text-[15px] font-bold">Darker<input type="range" min={0} max={70} value={Math.round(c.shade * 100)} onChange={(e) => put({ shade: Number(e.target.value) / 100 })} className="h-11 min-w-0 flex-1 accent-[#1765C0]" /></label>
          <h2 className="mb-2.5 mt-3 text-[15px] font-bold">Lettering</h2>
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(TYPE) as Lettering[]).map((k) => <button key={k} type="button" aria-pressed={c.type === k} onClick={() => put({ type: k })} className={`h-14 rounded-2xl text-[19px] ${TYPE[k].cls} ${c.type === k ? "bg-navy text-white" : "bg-bg text-navy hover:bg-surface-muted"}`}>{TYPE[k].name}</button>)}
          </div>
          <label className="mt-6 flex min-h-11 items-center justify-between text-[15px] font-bold">Show on Today<input type="checkbox" role="switch" checked={c.today} onChange={(e) => put({ today: e.target.checked })} className="peer sr-only" /><span aria-hidden="true" className="relative h-8 w-[52px] rounded-full bg-line-strong transition-colors after:absolute after:left-1 after:top-1 after:size-6 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2" /></label>
          <label className="mt-2 flex min-h-11 items-center justify-between gap-4 text-[15px] font-bold">Deck<select aria-label="Deck" value={c.deck} onChange={(e) => put({ deck: e.target.value, chapter: e.target.value === "life" ? c.chapter || CHAPTERS[0] : "" })} className="h-11 rounded-xl border border-line-strong bg-white px-3 text-base font-medium">{decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <div className="mt-6 flex gap-2">
            <button type="button" onClick={onClose} className={buttonClass("primary", "lg", "flex-1 !rounded-full")}>Done</button>
            <button type="button" aria-label="Delete card" onClick={() => { set(store.filter((x) => x.id !== c.id)); onClose(); }} className="grid size-12 place-items-center rounded-full text-muted hover:bg-surface-muted"><Trash2 className="size-5" aria-hidden="true" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Life plan: every card, by chapter. This is where he builds them. */
export function LifePlan({ editing = null }: { editing?: string | null }) {
  const router = useRouter();
  const cards = useCards().filter((c) => c.deck === "life");
  const [read, setRead] = useState(false);
  const [edit, setEdit] = useState<string | null>(editing);
  const add = (chapter: string) => { const id = `n${Date.now()}`; const last = store.map((c) => c.chapter).lastIndexOf(chapter); const next = [...store]; next.splice(last + 1, 0, { id, deck: "life", chapter, words: "", type: "book", photo: PHOTOS[store.length % PHOTOS.length], shade: 0.3, today: true }); set(next); setEdit(id); };
  return (
    <Shell at="decks" title="Life plan" sub={`${cards.length} cards`} back={() => router.push("/brand/next/decks")}
      action={<button type="button" onClick={() => setRead(true)} className={buttonClass("primary", "lg", "!rounded-full")}><BookOpen className="size-[18px]" aria-hidden="true" />Read</button>}>
      <div className="max-w-[1180px] space-y-9">
        {CHAPTERS.map((ch) => (
          <section key={ch} aria-label={ch}>
            <h2 className="mb-3 text-[22px] font-bold tracking-[-0.02em]">{ch}</h2>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
              {cards.filter((c) => c.chapter === ch).map((c) => (
                <button key={c.id} type="button" onClick={() => setEdit(c.id)} aria-label={`Edit: ${c.words}`} className="relative isolate flex aspect-[2/3] flex-col items-center justify-center overflow-hidden rounded-[22px] bg-navy px-3.5 transition-transform active:scale-[0.99] xl:px-5">
                  <Backdrop c={c} /><span className="xl:hidden"><Words c={c} unit={172} small /></span><span className="hidden xl:block"><Words c={c} unit={248} small /></span>
                  {c.body && <span className="mt-2.5 text-center text-[13px] leading-snug text-white xl:mt-4 xl:text-[15px]">{c.body}</span>}
                </button>
              ))}
              <button type="button" onClick={() => add(ch)} aria-label={`Add a card to ${ch}`} className="grid aspect-[2/3] place-items-center rounded-[22px] border-2 border-dashed border-line-strong text-primary hover:border-primary"><Plus className="size-7" aria-hidden="true" /></button>
            </div>
          </section>
        ))}
      </div>
      {read && <Reader cards={cards} start={cards[0].id} onClose={() => setRead(false)} />}
      {edit && <CardEditor id={edit} onClose={() => setEdit(null)} />}
    </Shell>
  );
}
