"use client";

import { saveCheckin } from "@/lib/data";
import { artOf } from "@/lib/art";
import { EditText } from "../plan-ui";
import { ArtCredit } from "./art-credit";

/** The picture card: today's focus over the day's art. Tap the words to change them, or the credit to see the art. */
export function FocusCard({ day, text, line }: { day: string; text: string; line: string }) {
  const art = artOf(day);
  return (
    <section aria-label="Today's focus" className="relative isolate flex min-h-[133px] flex-col justify-end overflow-hidden rounded-[22px] bg-[#0F3F7C] p-4 text-white md:min-h-[190px] md:p-6">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/brand/today/${art.name}.jpg`} alt="" draggable={false} style={{ objectPosition: art.focus }}
        className={`absolute inset-y-0 right-0 -z-20 h-full object-cover ${art.portrait ? "w-[58%] md:w-[46%] [mask-image:linear-gradient(to_right,transparent,#000_55%)]" : "w-full"}`} />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(13,52,104,0.94)_0%,rgba(18,78,156,0.66)_50%,rgba(23,101,192,0.16)_100%)]" />
      <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#D8EAFC]">Today&apos;s focus</p>
      <EditText wrap value={text} label="Today's focus" placeholder="What matters most today?"
        onSave={(v) => void saveCheckin(day, { daily_focus: v.trim().slice(0, 200) || null })}
        className={`mt-0.5 block w-full max-w-[36rem] resize-none overflow-hidden bg-transparent font-bold leading-[1.12] tracking-[-0.02em] text-white outline-none placeholder:text-white/80 focus:rounded-lg focus:ring-2 focus:ring-white/60 ${
          text.length > 44 ? "text-[21px] md:text-[28px]" : "text-[28px] md:text-[36px]"}`} />
      <div className="mt-1 flex items-end justify-between gap-3">
        <p className="min-h-4 shrink-0 text-xs text-[#D8EAFC]">{line}</p>
        <ArtCredit art={art} />
      </div>
    </section>
  );
}
