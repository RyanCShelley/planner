"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import type { TodayArt } from "@/lib/art";

/** The small credit on the picture card (or light footer); it opens the whole work with its story. */
export function ArtCredit({ art, tone = "light" }: { art: TodayArt; tone?: "light" | "muted" }) {
  const [open, setOpen] = useState(false);
  const cls =
    tone === "muted"
      ? "inline-flex min-h-9 min-w-0 items-center rounded-lg px-2 text-xs font-medium text-muted underline decoration-line-strong underline-offset-2 hover:text-navy"
      : "-my-3 -mr-1 min-h-11 min-w-0 rounded-lg px-1 text-right text-[11px] font-medium text-white/90 underline decoration-white/40 underline-offset-2 [text-shadow:0_1px_3px_rgba(11,36,54,0.9)] hover:decoration-white focus-visible:outline-2 focus-visible:outline-white";
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`About the art: ${art.title}`} className={cls}>
        <span className="block truncate">{tone === "muted" ? `Today's art: ${art.title}` : art.title}</span>
      </button>
      {open && <ArtDialog art={art} onClose={() => setOpen(false)} />}
    </>
  );
}

function ArtDialog({ art, onClose }: { art: TodayArt; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={`About the art: ${art.title}`} onCancel={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-[var(--navy)] p-0 text-white backdrop:bg-black/60 md:m-auto md:h-fit md:max-h-[90dvh] md:w-[min(92vw,60rem)] md:rounded-[var(--radius-panel)]">
      <button type="button" onClick={onClose} aria-label="Close"
        className="fixed right-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-10 grid size-11 place-items-center rounded-full bg-black/60 hover:bg-black/80 md:absolute md:top-3">
        <X className="size-5" aria-hidden="true" />
      </button>
      {/* On a Mac a tall work stands beside its story; a wide one sits above it. */}
      <div className={`pt-[env(safe-area-inset-top)] ${art.portrait ? "md:flex md:items-center" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/brand/today/full/${art.name}.jpg`} alt={`${art.title}, by ${art.artist}`} 
          className={`mx-auto max-h-[62dvh] min-h-40 w-auto max-w-full object-contain ${art.portrait ? "md:mx-0 md:max-h-[90dvh] md:max-w-[58%]" : ""}`} />
        <div className="space-y-3 p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:flex-1 md:p-7">
          <div>
            <h2 className="text-xl font-bold leading-tight md:text-2xl">{art.title}</h2>
            <p className="mt-1 text-sm text-white/85">{art.artist}, {art.date}</p>
            <p className="text-sm text-white/70">{[art.medium, art.museum].filter(Boolean).join(". ")}</p>
          </div>
          {art.story.map((p) => <p key={p} className="text-[15px] leading-relaxed">{p}</p>)}
          <a href={art.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline underline-offset-4">
            See it at the museum<ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </dialog>
  );
}
