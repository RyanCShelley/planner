"use client";
// Prototype only. Today stays shut until the morning ritual is done: one screen, one button, five short steps.
import { useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { AREA, CORE4 } from "./data";
import { Backdrop, useCards, Words } from "./cards";
import { MenuButton } from "./parts";
import { DEVOTIONAL, GROWTH, Talk } from "./talk";

const KEY = "helm-mock-morning";
const subs = new Set<() => void>();
export const setMorning = (done: boolean) => { try { if (done) sessionStorage.setItem(KEY, "1"); else sessionStorage.removeItem(KEY); } catch { /* private mode */ } subs.forEach((f) => f()); };
/** null until the browser has looked, so Today never flashes before the gate. */
export const useMorningDone = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => { try { return sessionStorage.getItem(KEY) === "1" || new URLSearchParams(location.search).has("open"); } catch { return false; } }, () => null as boolean | null);

const CORE: Record<string, string> = { faith: "Read Acts 9–12", fortitude: "Run 2 miles", family: "Ask everyone for June dates", field: "Approve the new designs" };

export function MorningGate() {
  const [step, setStep] = useState<number | null>(null);
  const cards = useCards();
  const plan = ["l1", "l0", "l5"].map((id) => cards.find((c) => c.id === id) ?? cards[0]);
  const money = cards.find((c) => c.id === "l9") ?? cards[0];
  // Three Life plan cards, then money, the Core 4, and two talks: five steps.
  const names = ["Life plan", "Life plan", "Life plan", "Finances", "Core 4", "Devotional", "Personal growth"];
  const nth = [0, 0, 0, 1, 2, 3, 4];
  if (step === null) return (
    <div className="relative isolate flex min-h-dvh flex-col bg-navy text-white">
      <Backdrop c={{ photo: "mist", shade: 0.15, chapter: "" }} />
      <div className="p-4 xl:p-8"><MenuButton at="today" light /></div>
      <div className="mx-auto mt-auto w-full max-w-[560px] px-6 pb-8 xl:pb-16">
        <h1 className="text-[52px] font-bold leading-[1.02] tracking-[-0.035em] xl:text-[68px]">Good morning, Ryan</h1>
        <p className="mt-3 text-[18px] leading-relaxed">Today opens when your ritual is done.</p>
        <button type="button" onClick={() => setStep(0)} className="mt-8 h-[68px] w-full rounded-full bg-white text-[19px] font-bold text-navy">Start morning ritual</button>
      </div>
    </div>
  );
  if (step === 5) return <Talk key="d" title="Devotional" lines={DEVOTIONAL} photo="bible" doneLabel="Next" onClose={() => setStep(null)} onDone={() => setStep(6)} />;
  if (step === 6) return <Talk key="g" title="Personal growth" lines={GROWTH} photo="alone" doneLabel="Finish" onClose={() => setStep(null)} onDone={() => setMorning(true)} />;
  const card = step < 3 ? plan[step] : money;
  return (
    <div className="relative isolate flex min-h-dvh flex-col bg-navy text-white">
      <Backdrop c={step === 4 ? { photo: "storm", shade: 0.35, chapter: "" } : card} />
      <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col px-5 pb-8 pt-4">
        <div role="img" aria-label={`Step ${nth[step] + 1} of 5`} className="flex gap-1.5">{[0, 1, 2, 3, 4].map((n) => <span key={n} className={`h-1 flex-1 rounded-full ${n <= nth[step] ? "bg-white" : "bg-white/30"}`} />)}</div>
        <div className="mt-2 flex items-center justify-between"><p className="text-[17px] font-bold">{names[step]}</p><button type="button" aria-label="Stop for now" onClick={() => setStep(null)} className="grid size-11 place-items-center rounded-full bg-white/15"><X className="size-5" aria-hidden="true" /></button></div>
        <div className="grid flex-1 place-items-center py-6">
          {step === 4 ? (
            <ul className="w-full space-y-6">{CORE4.map((k) => <li key={k}><span className="block text-[17px] text-white/85">{AREA[k].name}</span><span className="block text-[27px] font-bold leading-tight tracking-[-0.02em]">{CORE[k]}</span></li>)}</ul>
          ) : <Words c={card} unit={370} body />}
        </div>
        <button type="button" onClick={() => setStep(step + 1)} className="h-[60px] w-full rounded-full bg-white text-[18px] font-bold text-navy">Next</button>
      </div>
    </div>
  );
}
