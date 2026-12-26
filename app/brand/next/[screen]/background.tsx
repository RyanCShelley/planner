"use client";
// Prototype only. The three ways to fill a card: its gradient, a picture made from its words, or his own photo.
import { useState } from "react";
import { Check, ImagePlus, Sparkles } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { picture, sceneFor, useLook, wash, type Mood, type Pic, type Scene } from "./art";
import type { AreaKey } from "./data";

const SAY: Record<Scene, string> = {
  ship: "A small Roman-era ship crossing open water", road: "One runner on a winding road through the hills", lake: "A canoe on a mountain lake in June", lighthouse: "A lighthouse over calm water", book: "An open Bible by a window, coffee beside it",
  home: "A house on a hill with every window lit", peak: "A trail up a steep mountain with a flag on top", dock: "Two people sitting on a dock, watching the sun go down", oak: "An old oak with a sapling next to it", field: "Rows of wheat, ready to harvest", stars: "A small boat steering by one bright star",
};
const MOODS: Mood[] = ["dawn", "day", "night"];

export function BackgroundPicker({ area, words, own, onPick }: { area: AreaKey; words: string; own?: Pic | null; onPick: (p: Pic | null) => void }) {
  const look = useLook();
  const [mode, setMode] = useState<"gradient" | "make" | "photo">(own ? "make" : "gradient");
  const [ask, setAsk] = useState(SAY[sceneFor(words)]);
  const [made, setMade] = useState<Pic[] | null>(own ? MOODS.map((mood) => ({ scene: own.scene, mood })) : null);
  const [busy, setBusy] = useState(false);
  function make() {
    setBusy(true); setMade(null);
    setTimeout(() => {
      const guess = (Object.keys(SAY) as Scene[]).find((k) => SAY[k] === ask) ?? sceneFor(ask);
      const next = MOODS.map((mood) => ({ scene: guess, mood }));
      setMade(next); setBusy(false); onPick(next[0]);
    }, 1100);
  }
  const tab = (k: typeof mode, label: string) => (
    <button type="button" aria-pressed={mode === k} onClick={() => { setMode(k); if (k === "gradient") onPick(null); }}
      className={`h-11 rounded-full text-sm font-semibold ${mode === k ? "bg-navy text-white" : "text-navy hover:bg-surface-muted"}`}>{label}</button>
  );
  return (
    <div>
      <div className="grid grid-cols-3 gap-1 rounded-full bg-bg p-1">{tab("gradient", "Gradient")}{tab("make", "Create one")}{tab("photo", "Your photo")}</div>
      {mode === "gradient" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={wash(area, 0, look === "blue")} alt="" className="mt-3 h-[104px] w-full rounded-2xl object-cover" />
      )}
      {mode === "photo" && (
        <button type="button" className="mt-3 flex h-[104px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-strong text-[15px] font-semibold text-primary"><ImagePlus className="size-5" aria-hidden="true" />Choose a photo</button>
      )}
      {mode === "make" && (
        <div className="mt-3">
          <label className="block text-sm font-semibold">What should it show?
            <textarea value={ask} onChange={(e) => setAsk(e.target.value)} rows={2} className="mt-1.5 w-full resize-none rounded-2xl border border-line bg-white p-3 text-base font-normal leading-snug outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" /></label>
          {(made || busy) && (
            <div className="mt-2 grid grid-cols-3 gap-2" aria-busy={busy}>
              {busy ? MOODS.map((m) => <span key={m} className="aspect-[4/3] animate-pulse rounded-2xl bg-primary-soft" />)
                : made!.map((p) => { const on = own?.scene === p.scene && own.mood === p.mood; return (
                  <button key={p.mood} type="button" aria-label={`Use the ${p.mood} version`} aria-pressed={on} onClick={() => onPick(p)} className={`relative aspect-[4/3] overflow-hidden rounded-2xl ${on ? "ring-[3px] ring-primary ring-offset-2" : ""}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={picture(p)} alt="" className="size-full object-cover" />{on && <span className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-primary text-white"><Check className="size-3.5" strokeWidth={3} aria-hidden="true" /></span>}</button>); })}
            </div>
          )}
          <button type="button" disabled={busy || !ask.trim()} onClick={make} className={buttonClass("secondary", "lg", "mt-3 w-full !rounded-full")}><Sparkles className="size-4" aria-hidden="true" />{busy ? "Creating" : made ? "Create three more" : "Create three pictures"}</button>
        </div>
      )}
    </div>
  );
}
