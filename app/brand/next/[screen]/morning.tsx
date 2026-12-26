"use client";
// Prototype only. Today stays shut until the morning ritual is done: one screen, one button, his steps in his order.
import { useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { AREA, CORE4, type CardData } from "./data";
import { Backdrop, useCards, Words } from "./cards";
import { MenuButton } from "./parts";
import { useRitual, type Step } from "./ritual";
import { DEVOTIONAL, GROWTH, Talk } from "./talk";

const KEY = "helm-mock-morning";
const subs = new Set<() => void>();
export const setMorning = (done: boolean) => { try { if (done) sessionStorage.setItem(KEY, "1"); else sessionStorage.removeItem(KEY); } catch { /* private mode */ } subs.forEach((f) => f()); };
/** null until the browser has looked, so Today never flashes before the gate. */
export const useMorningDone = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => { try { return sessionStorage.getItem(KEY) === "1" || new URLSearchParams(location.search).has("open"); } catch { return false; } }, () => null as boolean | null);

const CORE: Record<string, string> = { faith: "Read Acts 9–12", fortitude: "Run 2 miles", family: "Ask everyone for June dates", field: "Approve the new designs" };

type Screen = { nth: number; name: string; card?: CardData; talk?: "devotional" | "growth" };
/** His steps, in his order, one screen at a time. A deck gives as many cards as he asked for. */
function screensOf(steps: Step[], cards: CardData[]): Screen[] {
  const out: Screen[] = [];
  let nth = 0;
  for (const s of steps.filter((x) => x.on)) {
    if (s.kind === "deck" || s.kind === "money") {
      const mine = cards.filter((c) => (s.kind === "money" ? c.chapter === "Finances" : c.deck === s.id && c.chapter !== "Finances"));
      if (!mine.length) continue;
      for (const card of s.count ? mine.slice(0, s.count) : mine) out.push({ nth, name: s.name, card });
    } else out.push({ nth, name: s.name, talk: s.kind === "core4" ? undefined : s.kind });
    nth++;
  }
  return out;
}

export function MorningGate() {
  const [step, setStep] = useState<number | null>(null);
  const cards = useCards();
  const screens = screensOf(useRitual().steps, cards);
  const total = (screens.at(-1)?.nth ?? 0) + 1;
  const last = step === screens.length - 1;
  const next = () => { if (last || step === null) setMorning(true); else setStep(step + 1); };
  if (step === null) return (
    <div className="relative isolate flex min-h-dvh flex-col bg-navy text-white">
      <Backdrop c={{ photo: "mist", shade: 0.15, chapter: "" }} />
      <div className="p-4 xl:p-8"><MenuButton at="today" light /></div>
      <div className="mx-auto mt-auto w-full max-w-[560px] px-6 pb-8 xl:pb-16">
        <h1 className="text-[52px] font-bold leading-[1.02] tracking-[-0.035em] xl:text-[68px]">Good morning, Ryan</h1>
        <p className="mt-3 text-[18px] leading-relaxed">Today opens when your ritual is done.</p>
        <button type="button" onClick={() => (screens.length ? setStep(0) : setMorning(true))} className="mt-8 h-[68px] w-full rounded-full bg-white text-[19px] font-bold text-navy">Start morning ritual</button>
      </div>
    </div>
  );
  const at = screens[step];
  if (at.talk) return <Talk key={at.talk} title={at.name} lines={at.talk === "growth" ? GROWTH : DEVOTIONAL} photo={at.talk === "growth" ? "alone" : "bible"} doneLabel={last ? "Finish" : "Next"} onClose={() => setStep(null)} onDone={next} />;
  return (
    <div className="relative isolate flex min-h-dvh flex-col bg-navy text-white">
      <Backdrop c={at.card ?? { photo: "storm", shade: 0.35, chapter: "" }} />
      <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col px-5 pb-8 pt-4">
        <div role="img" aria-label={`Step ${at.nth + 1} of ${total}`} className="flex gap-1.5">{Array.from({ length: total }, (_, n) => n).map((n) => <span key={n} className={`h-1 flex-1 rounded-full ${n <= at.nth ? "bg-white" : "bg-white/30"}`} />)}</div>
        <div className="mt-2 flex items-center justify-between"><p className="text-[17px] font-bold">{at.name}</p><button type="button" aria-label="Stop for now" onClick={() => setStep(null)} className="grid size-11 place-items-center rounded-full bg-white/15"><X className="size-5" aria-hidden="true" /></button></div>
        <div className="grid flex-1 place-items-center py-6">
          {!at.card ? (
            <ul className="w-full space-y-6">{CORE4.map((k) => <li key={k}><span className="block text-[17px] text-white/85">{AREA[k].name}</span><span className="block text-[27px] font-bold leading-tight tracking-[-0.02em]">{CORE[k]}</span></li>)}</ul>
          ) : <Words c={at.card} unit={370} body />}
        </div>
        <button type="button" onClick={next} className="h-[60px] w-full rounded-full bg-white text-[18px] font-bold text-navy">{last ? "Finish" : "Next"}</button>
      </div>
    </div>
  );
}
