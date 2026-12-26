"use client";

// Devotional and Personal development, talked through with Helm: the conversation and its message box, and the
// entry it becomes once saved. Used by the Morning ritual and Notebooks; state lives in useReflection().

import { ArrowUp, ChevronDown, MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { HelmCompass } from "@/components/brand/helm-compass";
import { MicButton, VoiceProblem } from "@/components/mic-button";
import { HelmWorkingLabel } from "@/components/ui/helm-working";
import { useVoice } from "@/lib/use-voice";
import type { ReflectionTurn } from "@/lib/types";
import type { Reflection } from "./use-reflection";

const STATUS = {
  saving: "Saving…",
  saved: "Saved as you go",
  offline: "Saved offline",
  unsent: "Kept on this device until you're back online",
} as const;

function Turns({ chat }: { chat: ReflectionTurn[] }) {
  return chat.map((t, i) =>
    t.role === "saved" ? (
      <p key={i} className="text-center text-[11px] font-medium text-muted">
        Saved {new Date(t.text).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
      </p>
    ) : t.role === "me" ? (
      <div key={i} className="flex justify-end">
        <p className="max-w-[86%] whitespace-pre-wrap break-words rounded-[20px] bg-primary px-4 py-2.5 text-[15px] leading-relaxed text-white">
          <span className="sr-only">You: </span>
          {t.text}
        </p>
      </div>
    ) : (
      <div key={i} className="flex items-start gap-2.5">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-primary text-white">
          <HelmCompass className="size-4" />
        </span>
        <p className="min-w-0 flex-1 whitespace-pre-wrap break-words pt-0.5 text-[15px] leading-relaxed text-navy">
          <span className="sr-only">Helm: </span>
          {t.text}
        </p>
      </div>
    ),
  );
}

/** The conversation, with the message box underneath. Fills a flex column. */
export function ReflectionTalk({ r }: { r: Reflection }) {
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const voice = useVoice({
    place: `talk:${r.book.id}`,
    onText: (spoken) => r.setDraft((d) => (d.trim() ? `${d.trimEnd()} ${spoken}` : spoken)),
  });

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [r.chat.length, r.busy]);

  // The box grows with what he writes, up to about six lines.
  useEffect(() => {
    if (!box.current) return;
    box.current.style.height = "auto";
    box.current.style.height = `${Math.min(box.current.scrollHeight, 168)}px`;
  }, [r.draft]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={log} role="log" aria-label={`${r.book.name} conversation`} className="mt-2 min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4 pt-2">
        <Turns chat={r.chat} />
        {r.busy && (
          <div role="status" className="text-xs text-muted">
            <HelmWorkingLabel label={r.busy === "saving" ? "Writing up your entry…" : "Helm is thinking…"} />
          </div>
        )}
      </div>

      <div className="shrink-0 px-4 pb-2 pt-1">
        {(r.notice || r.full) && (
          <p role="status" className="mb-2 px-2 text-xs text-navy">
            {r.full ? "This conversation is full. Save it to keep it as your entry." : r.notice}
          </p>
        )}
        <VoiceProblem voice={voice} className="mb-2" />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void r.send();
          }}
          className="flex items-end gap-1.5 rounded-[27px] border border-line bg-white p-1.5 pl-4 shadow-[0_6px_20px_rgba(16,35,55,0.08)] focus-within:border-primary"
        >
          <textarea
            ref={box}
            rows={1}
            value={r.draft}
            onChange={(e) => r.setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends on a keyboard; on a phone it starts a new line, for prayers and longer thoughts.
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || window.matchMedia("(pointer: coarse)").matches) return;
              e.preventDefault();
              void r.send();
            }}
            aria-label="Your message"
            placeholder="Write or speak…"
            className="min-h-10 min-w-0 flex-1 resize-none bg-transparent py-2 text-base leading-6 text-navy outline-none placeholder:text-muted"
          />
          <MicButton label="your message" size="size-10" voice={voice} />
          <button
            type="submit"
            disabled={!r.draft.trim() || r.busy !== null || r.full}
            aria-label="Send"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-white hover:bg-primary-hover disabled:opacity-40"
          >
            <ArrowUp className="size-[18px]" strokeWidth={2.5} aria-hidden="true" />
          </button>
        </form>
        <p className="mt-1.5 min-h-4 px-2 text-[11px] text-muted">
          <span role="status">{r.status ? STATUS[r.status] : ""}</span>
          {!r.status && !r.book.ai_read && "Private notebook: Helm asks your questions, and nothing goes to AI."}
        </p>
      </div>
    </div>
  );
}

/** The saved entry: his answers, each editable, with the whole conversation kept underneath. */
export function ReflectionNote({ r, earlier }: { r: Reflection; earlier?: string }) {
  const [editing, setEditing] = useState<number | null>(null);
  const talked = r.chat.some((t) => t.role === "saved");
  return (
    <div className="space-y-3">
      {r.notice && <p role="status" className="px-1 text-xs text-navy">{r.notice}</p>}
      {r.fields.map((f, i) => (
        <section key={`${f.q}-${i}`} aria-label={f.q} className="rounded-[20px] border border-line bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold text-primary">{f.q}</h3>
            <button
              type="button"
              onClick={() => setEditing(editing === i ? null : i)}
              aria-label={`${editing === i ? "Done editing" : f.a.trim() ? "Edit" : "Add"} ${f.q}`}
              className="-my-2 -mr-2 min-h-10 rounded-full px-3 text-xs font-semibold text-primary hover:bg-primary-soft"
            >
              {editing === i ? "Done" : f.a.trim() ? "Edit" : "Add"}
            </button>
          </div>
          {editing === i ? (
            <textarea
              autoFocus
              value={f.a}
              rows={5}
              aria-label={f.q}
              onChange={(e) => r.editAnswer(i, e.target.value)}
              className="mt-2 w-full resize-y rounded-xl border border-line bg-bg/50 px-3 py-2 text-base leading-relaxed text-navy outline-none focus:border-primary"
            />
          ) : (
            <p className={`mt-1 whitespace-pre-wrap break-words text-[15px] leading-relaxed ${f.a.trim() ? "text-navy" : "text-muted"}`}>
              {f.a.trim() || "Not covered this time."}
            </p>
          )}
        </section>
      ))}
      {earlier && (
        <section aria-label="Earlier notes" className="rounded-[20px] border border-line bg-white p-4">
          <h3 className="text-[13px] font-bold text-primary">Earlier notes</h3>
          <p className="mt-1 whitespace-pre-wrap text-[15px] leading-relaxed text-navy">{earlier}</p>
        </section>
      )}
      <button
        type="button"
        onClick={r.keepTalking}
        disabled={r.busy !== null}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold text-primary hover:bg-primary-soft disabled:opacity-60"
      >
        <MessageCircle className="size-4" aria-hidden="true" />
        {talked ? "Keep talking" : "Talk it through with Helm"}
      </button>
      {talked && (
        <details className="group rounded-[20px] border border-line bg-white">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold text-navy [&::-webkit-details-marker]:hidden">
            The whole conversation
            <ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-4 border-t border-line px-4 py-4">
            <Turns chat={r.chat} />
          </div>
        </details>
      )}
    </div>
  );
}
