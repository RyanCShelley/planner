"use client";

import { Play } from "lucide-react";
import { saveCheckin } from "@/lib/data";
import { artOf } from "@/lib/art";
import { EditText } from "../plan-ui";
import { ArtCredit } from "./art-credit";

/** The picture card: today's focus over the day's art. Tap the words to change them, or Open story to swipe through the day. */
export function FocusCard({ day, text, line, onOpenStory }: { day: string; text: string; line: string; onOpenStory?: () => void }) {
  const art = artOf(day);
  return (
    <section aria-label="Today's focus" className="relative isolate flex min-h-[138px] flex-col justify-between overflow-hidden rounded-[22px] bg-[#0F3F7C] p-4 text-white md:min-h-[194px] md:p-6">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/brand/today/${art.name}.jpg`} alt="" draggable={false} style={{ objectPosition: art.focus }}
        className={`absolute inset-y-0 right-0 -z-20 h-full object-cover ${art.portrait ? "w-[58%] md:w-[46%] [mask-image:linear-gradient(to_right,transparent,#000_55%)]" : "w-full"}`} />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(13,52,104,0.94)_0%,rgba(18,78,156,0.66)_50%,rgba(23,101,192,0.16)_100%)]" />
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#D8EAFC]">Today&apos;s focus</p>
        {onOpenStory && (
          <button
            type="button"
            onClick={onOpenStory}
            className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 text-[11px] font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/25"
          >
            <Play className="size-2.5 fill-current" aria-hidden="true" />
            Open story
          </button>
        )}
      </div>
      <div className="mt-1.5">
        <EditText wrap value={text} label="Today's focus" placeholder="What matters most today?"
          onSave={(v) => void saveCheckin(day, { daily_focus: v.trim().slice(0, 200) || null })}
          className={`block w-full max-w-[36rem] resize-none overflow-hidden bg-transparent font-bold leading-[1.12] tracking-[-0.02em] text-white outline-none placeholder:text-white/80 focus:rounded-lg focus:ring-2 focus:ring-white/60 ${
            text.length > 44 ? "text-[21px] md:text-[28px]" : "text-[28px] md:text-[36px]"}`} />
        <div className="mt-1.5 flex flex-col gap-1.5 md:flex-row md:items-end md:justify-between md:gap-3">
          <p className="min-h-4 max-w-[38rem] flex-1 line-clamp-3 text-xs leading-relaxed text-[#D8EAFC] md:line-clamp-2">{line}</p>
          <div className="self-end md:self-auto"><ArtCredit art={art} /></div>
        </div>
      </div>
    </section>
  );
}
