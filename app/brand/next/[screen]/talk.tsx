"use client";
// Prototype only. Talking out loud with Skipper. The conversation is scripted; nothing is recorded or spoken here.
import { useEffect, useRef, useState } from "react";
import { Keyboard, Mic, Pause, X } from "lucide-react";
import { Backdrop } from "./cards";
import { SkipperMark } from "./parts";

type Line = { me?: boolean; text: string };
export const DEVOTIONAL: Line[] = [
  { text: "Morning, Ryan. What did you read today?" },
  { me: true, text: "Acts nine. Saul on the road to Damascus." },
  { text: "What stood out to you?" },
  { me: true, text: "Ananias was scared, and he went anyway." },
  { text: "Where do you need to go anyway this week?" },
];
export const GROWTH: Line[] = [
  { text: "What did you learn yesterday that you want to keep?" },
  { me: true, text: "I listen better when I put the phone in a drawer." },
  { text: "What will you do with that today?" },
];

export function Talk({ title, lines, photo = "night-sea", onClose, onDone, doneLabel = "Save" }: { title: string; lines: Line[]; photo?: string; onClose: () => void; onDone: () => void; doneLabel?: string }) {
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(0);
  const [paused, setPaused] = useState(false);
  const [typing, setTyping] = useState(false);
  const [extra, setExtra] = useState<Line[]>([]);
  const [t, setT] = useState("");
  const all = [...lines, ...extra];
  const line = all[at];
  const parts = line.text.split(" ");
  const waiting = at === all.length - 1 && shown >= parts.length;
  useEffect(() => {
    if (paused || waiting) return;
    const id = setTimeout(() => { if (shown < parts.length) setShown(shown + 1); else { setAt(at + 1); setShown(0); } }, shown < parts.length ? (line.me ? 230 : 190) : 1300);
    return () => clearTimeout(id);
  });
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [at]);
  const me = waiting ? !line.me : !!line.me;
  const state = paused ? "Paused" : me ? "Listening" : "Skipper is talking";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#050B14]">
      <style>{`@keyframes sk-bar{0%,100%{transform:scaleY(.22)}50%{transform:scaleY(1)}}@media (prefers-reduced-motion:reduce){.sk-bar{animation:none!important;transform:scaleY(.5)}}`}</style>
      <div role="dialog" aria-modal="true" aria-label={title} className="relative isolate flex h-dvh w-full flex-col overflow-hidden text-white xl:h-[min(860px,94dvh)] xl:w-[520px] xl:rounded-[34px]">
        <Backdrop c={{ photo, shade: 0.25, chapter: "" }} />
        <div className="flex items-center gap-3 p-4"><SkipperMark size={36} /><p className="flex-1 text-[17px] font-bold">{title}</p>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-11 place-items-center rounded-full bg-white/15"><X className="size-5" aria-hidden="true" /></button></div>
        <div ref={log} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-7 [scrollbar-width:none]">
          <div className="mt-auto space-y-4 pb-6">
            {all.slice(Math.max(0, at - 2), at).map((l, i) => <p key={`${at}-${i}`} className={`text-[17px] leading-snug ${l.me ? "text-right text-[#9CCFFF]" : "text-white/80"}`}>{l.text}</p>)}
            <p aria-live="polite" className={`text-[33px] font-bold leading-[1.15] tracking-[-0.025em] [text-wrap:balance] ${line.me ? "text-right text-[#9CCFFF]" : ""}`}>{parts.slice(0, shown).join(" ")}<span className="opacity-0">{parts.length > shown ? ` ${parts.slice(shown).join(" ")}` : ""}</span></p>
          </div>
        </div>
        <div className="flex h-16 items-center justify-center gap-1.5" aria-hidden="true">
          {Array.from({ length: 21 }, (_, i) => <span key={i} className={`sk-bar w-1 rounded-full ${me ? "bg-[#9CCFFF]" : "bg-white"}`} style={{ height: 14 + 38 * Math.sin((i / 20) * Math.PI), animation: paused ? "none" : `sk-bar ${0.7 + (i % 5) * 0.13}s ease-in-out ${i * -0.11}s infinite`, transform: "scaleY(.22)" }} />)}
        </div>
        <p role="status" className="mt-1 text-center text-[15px] font-semibold">{state}</p>
        {typing ? (
          <form onSubmit={(e) => { e.preventDefault(); if (!t.trim()) return; setExtra([...extra, { me: true, text: t.trim() }, { text: "This is a mockup, so I can't answer that yet." }]); setT(""); setTyping(false); setPaused(false); }} className="m-5 mb-8 flex gap-2">
            <input autoFocus value={t} onChange={(e) => setT(e.target.value)} aria-label="Type to Skipper" placeholder="Type to Skipper" className="h-[52px] min-w-0 flex-1 rounded-full bg-white px-5 text-base text-navy outline-none placeholder:text-muted" /><button className="h-[52px] rounded-full bg-primary px-6 font-bold">Send</button></form>
        ) : (
          <div className="grid grid-cols-3 items-center px-6 pb-8 pt-5">
            <button type="button" aria-label="Type instead" onClick={() => { setTyping(true); setPaused(true); }} className="grid size-[52px] place-items-center justify-self-start rounded-full bg-white/15"><Keyboard className="size-6" aria-hidden="true" /></button>
            <button type="button" aria-label={paused ? "Keep talking" : "Pause"} onClick={() => setPaused(!paused)} className="grid size-[76px] place-items-center justify-self-center rounded-full bg-white text-navy">{paused ? <Mic className="size-8" aria-hidden="true" /> : <Pause className="size-8" fill="currentColor" strokeWidth={0} aria-hidden="true" />}</button>
            <button type="button" onClick={onDone} className="h-[52px] justify-self-end rounded-full bg-white/15 px-6 text-base font-bold">{doneLabel}</button>
          </div>
        )}
      </div>
    </div>
  );
}
