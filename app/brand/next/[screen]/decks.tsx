"use client";
// Prototype only. Decks: named sets of cards he builds, puts in order and reads from first to last.
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpen, Plus, X } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { addCards, Backdrop, CardEditor, moveCard, Reader, removeDeckCards, useCards, Words } from "./cards";
import { PHOTOS, type CardData, type Lettering } from "./data";
import { decksOf, newDeck, patchStep, removeDeck, renameDeck, useRitual, type Step } from "./ritual";
import { Shell, Switch } from "./parts";

const LETTERS: Lettering[] = ["book", "bold", "thin", "clean"];
/** One card per line. A name or verse can follow a dash: "Iron sharpens iron - Proverbs 27:17". */
export function parseCards(text: string, deck: string, from: number): CardData[] {
  return text.split("\n").map((l) => l.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "")).filter(Boolean).map((l, i) => {
    const m = l.match(/^(.{4,}?)\s*(?:\s[-–]\s|\s*—\s*)([^—]{2,40})$/);
    const n = from + i;
    return { id: `d${Date.now()}-${i}`, deck, chapter: "", words: (m ? m[1] : l).replace(/^["“”']+|["“”']+$/g, "").slice(0, 180), by: m?.[2].trim(), type: LETTERS[n % 4], photo: PHOTOS[(n * 5 + 2) % PHOTOS.length], shade: 0.25, today: false };
  });
}

const count = (n: number) => `${n} ${n === 1 ? "card" : "cards"}`;

export function Decks() {
  const id = useSearchParams().get("d");
  const deck = decksOf(useRitual().steps).find((d) => d.id === id);
  return deck ? <DeckPage key={deck.id} deck={deck} /> : <Shelf />;
}

function Shelf() {
  const router = useRouter();
  const cards = useCards();
  const decks = decksOf(useRitual().steps);
  const [making, setMaking] = useState(false);
  return (
    <Shell at="decks" title="Decks">
      <ul className="grid max-w-[1180px] grid-cols-2 gap-x-4 gap-y-7 pt-3 xl:grid-cols-4 xl:gap-x-7">
        {decks.map((d) => {
          const mine = cards.filter((c) => c.deck === d.id);
          return (
            <li key={d.id}>
              <button type="button" onClick={() => router.push(d.id === "life" ? "/brand/next/life-plan" : `/brand/next/decks?d=${d.id}`)} className="block w-full text-left transition-transform active:scale-[0.98]">
                <span className="relative block aspect-[2/3]">
                  <span aria-hidden="true" className="absolute inset-x-5 -top-3 h-10 rounded-t-[18px] bg-[#C5D1DC]" />
                  <span aria-hidden="true" className="absolute inset-x-2.5 -top-1.5 h-10 rounded-t-[20px] bg-[#7F97AC]" />
                  <span className="absolute inset-0 isolate grid place-items-center overflow-hidden rounded-[22px] bg-navy px-3.5">
                    {mine[0] && <><Backdrop c={mine[0]} /><span aria-hidden="true" className="xl:hidden"><Words c={mine[0]} unit={168} small /></span><span aria-hidden="true" className="hidden xl:block"><Words c={mine[0]} unit={240} small /></span></>}
                  </span>
                </span>
                <span className="mt-3 block text-[17px] font-bold leading-tight tracking-[-0.01em]">{d.name}</span>
                <span className="block text-sm text-muted">{count(mine.length)}</span>
              </button>
            </li>
          );
        })}
        <li><button type="button" onClick={() => setMaking(true)} className="grid aspect-[2/3] w-full place-items-center rounded-[22px] border-2 border-dashed border-line-strong font-bold text-primary hover:border-primary"><span className="grid justify-items-center gap-2"><Plus className="size-7" aria-hidden="true" />New deck</span></button></li>
      </ul>
      {making && <ListSheet onClose={() => setMaking(false)} onMake={(name, text) => { const nid = newDeck(name); addCards(parseCards(text, nid, 0)); router.push(`/brand/next/decks?d=${nid}`); }} />}
    </Shell>
  );
}

function DeckPage({ deck }: { deck: Step }) {
  const router = useRouter();
  const cards = useCards().filter((c) => c.deck === deck.id);
  const [read, setRead] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const [order, setOrder] = useState(false);
  const [adding, setAdding] = useState(false);
  const one = () => { const id = `n${Date.now()}`; addCards([{ ...parseCards("New card", deck.id, cards.length)[0], id, words: "" }]); setEdit(id); };
  return (
    <Shell at="decks" title={deck.name} sub={count(cards.length)} back={() => router.push("/brand/next/decks")}
      action={cards.length > 0 && <button type="button" onClick={() => setRead(true)} className={buttonClass("primary", "lg", "!rounded-full")}><BookOpen className="size-[18px]" aria-hidden="true" />Read</button>}>
      <div className="max-w-[1180px]">
        <div className="mb-3 flex gap-5 text-[15px] font-bold text-primary">
          <button type="button" onClick={() => setAdding(true)} className="h-11">Paste a list</button>
          {cards.length > 1 && <button type="button" aria-pressed={order} onClick={() => setOrder(!order)} className="h-11">{order ? "Done" : "Change order"}</button>}
        </div>
        <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
          {cards.map((c, i) => (
            <li key={c.id} className="relative">
              <button type="button" disabled={order} onClick={() => setEdit(c.id)} aria-label={`Edit: ${c.words || "empty card"}`} className="relative isolate grid aspect-[2/3] w-full place-items-center overflow-hidden rounded-[22px] bg-navy px-3.5 transition-transform active:scale-[0.99]">
                <Backdrop c={c} /><span className="xl:hidden"><Words c={c} unit={172} small /></span><span className="hidden xl:block"><Words c={c} unit={248} small /></span>
              </button>
              {order && <span className="absolute inset-x-3 bottom-3 flex justify-between">
                <button type="button" aria-label={`Move earlier: ${c.words}`} disabled={i === 0} onClick={() => moveCard(c.id, -1)} className="grid size-12 place-items-center rounded-full bg-white text-navy disabled:opacity-0"><ArrowLeft className="size-5" aria-hidden="true" /></button>
                <button type="button" aria-label={`Move later: ${c.words}`} disabled={i === cards.length - 1} onClick={() => moveCard(c.id, 1)} className="grid size-12 place-items-center rounded-full bg-white text-navy disabled:opacity-0"><ArrowRight className="size-5" aria-hidden="true" /></button>
              </span>}
            </li>
          ))}
          {!order && <li><button type="button" onClick={one} aria-label="Add a card" className="grid aspect-[2/3] w-full place-items-center rounded-[22px] border-2 border-dashed border-line-strong text-primary hover:border-primary"><Plus className="size-7" aria-hidden="true" /></button></li>}
        </ul>
        <section aria-label="Deck settings" className="mt-8 max-w-[560px] rounded-[22px] border border-line bg-white px-5 py-2">
          <label className="flex min-h-[60px] items-center justify-between gap-4 text-[16px] font-bold">Name<input value={deck.name} onChange={(e) => renameDeck(deck.id, e.target.value.slice(0, 40))} className="h-11 min-w-0 flex-1 rounded-xl bg-transparent px-2 text-right font-medium outline-none focus:ring-2 focus:ring-primary" /></label>
          <Switch label="Read in the morning ritual" on={deck.on} onChange={(on) => patchStep(deck.id, { on })} />
          {deck.on && <HowMany deck={deck} />}
          <button type="button" onClick={() => { removeDeckCards(deck.id); removeDeck(deck.id); router.push("/brand/next/decks"); }} className="h-14 text-[16px] font-medium text-muted underline underline-offset-4">Delete deck</button>
        </section>
      </div>
      {read && <Reader cards={cards} start={cards[0].id} onClose={() => setRead(false)} />}
      {edit && <CardEditor id={edit} onClose={() => { setEdit(null); }} />}
      {adding && <ListSheet deck={deck.name} onClose={() => setAdding(false)} onMake={(_, text) => { addCards(parseCards(text, deck.id, cards.length)); setAdding(false); }} />}
    </Shell>
  );
}

export function HowMany({ deck }: { deck: Step }) {
  return (
    <div role="group" aria-label="Cards a day" className="flex min-h-[60px] items-center justify-between gap-2 text-[16px] font-bold"><span className="whitespace-nowrap text-[15px] font-medium text-muted">Cards a day</span>
      <span className="flex gap-1.5">{([1, 3, 0] as const).map((n) => <button key={n} type="button" aria-pressed={deck.count === n} onClick={() => patchStep(deck.id, { count: n })} className={`h-11 min-w-12 rounded-full px-3.5 text-[15px] ${deck.count === n ? "bg-navy text-white" : "bg-bg text-navy"}`}>{n || "All"}</button>)}</span>
    </div>
  );
}

function ListSheet({ deck, onClose, onMake }: { deck?: string; onClose: () => void; onMake: (name: string, text: string) => void }) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const n = parseCards(text, "", 0).length;
  const title = deck ? `Add to ${deck}` : "New deck";
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-navy/50 xl:grid xl:place-items-center" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (deck ? n : name.trim()) onMake(name.trim(), text); }} className="w-full rounded-t-[30px] bg-white p-5 pb-8 xl:w-[560px] xl:rounded-[30px] xl:p-7">
        <div className="flex items-center justify-between"><h2 className="text-[23px] font-bold tracking-[-0.02em]">{title}</h2><button type="button" aria-label="Close" onClick={onClose} className="-mr-2 grid size-11 place-items-center text-muted"><X className="size-5" aria-hidden="true" /></button></div>
        {!deck && <label className="mt-3 block text-[15px] font-bold">Name<input autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} className="mt-1.5 h-[52px] w-full rounded-2xl border border-line-strong px-4 text-[17px] font-medium outline-none focus:border-primary focus:ring-1 focus:ring-primary" /></label>}
        <label className="mt-4 block text-[15px] font-bold">Quotes, one per line<textarea autoFocus={!!deck} value={text} onChange={(e) => setText(e.target.value)} rows={7} placeholder={"Iron sharpens iron - Proverbs 27:17"} className="mt-1.5 w-full resize-none rounded-2xl border border-line-strong p-4 text-[17px] font-medium leading-relaxed outline-none placeholder:text-muted focus:border-primary focus:ring-1 focus:ring-primary" /></label>
        <button disabled={deck ? !n : !name.trim()} className={buttonClass("primary", "lg", "mt-4 w-full !rounded-full !h-14 !text-[17px]")}>{n ? `Make ${count(n)}` : deck ? "Make cards" : "Make deck"}</button>
      </form>
    </div>
  );
}
