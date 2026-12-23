"use client";

// Ask Helm (Part 3 — Figma frames 06, 11, 12, Chat · Approvals, Desktop/iPad Today):
// Persistent daily thread, immediate single edits with Undo, server-backed Approval cards for
// deletes / bulk changes / Replan my day, and Voice capture with Review + Show original.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  Camera,
  Check,
  ChevronRight,
  Clock,
  ListPlus,
  Mic,
  Plus,
  Trash2,
} from "lucide-react";
import { artOf } from "@/lib/art";
import { openAskHelm, openCapture } from "@/lib/data";
import { today } from "@/lib/dates";
import {
  approveProposal,
  cancelProposal,
  replanMyDay,
  sendToHelm,
  setChatInput,
  setChatView,
  undoChatAction,
  useHelmChat,
} from "@/lib/helm-chat";
import type { ChatAction, ChatProposal } from "@/lib/types";
import { HelmCompass } from "./brand/helm-compass";
import { HelmWorkingLabel } from "./ui/helm-working";
import { VoiceCaptureSheet } from "./voice-capture-sheet";

export const WHATS_NEXT = "What should I do next today?";

/** The bar: plus (a task or a photo), the input, the microphone (opens Voice capture sheet), and Send. */
export function AskBar({ onSent, inputRef }: { onSent?: () => void; inputRef?: React.RefObject<HTMLInputElement | null> }) {
  const { input, loading } = useHelmChat();
  const [adding, setAdding] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!adding) return;
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setAdding(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAdding(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [adding]);

  const add = (mode: "text" | "photo") => {
    setAdding(false);
    openCapture(mode);
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || loading) return;
    void sendToHelm(input);
    onSent?.();
  }

  function handleVoiceSend(text: string, originalTranscript: string) {
    void sendToHelm(text, { originalTranscript });
    onSent?.();
  }

  const menuItem = "flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-navy hover:bg-primary-soft";
  return (
    <div ref={wrap} className="relative">
      {adding && (
        <div role="menu" aria-label="Add" className="absolute bottom-full left-0 mb-2 w-48 rounded-2xl border border-line bg-white p-1.5 shadow-[0_12px_32px_rgba(16,35,55,0.16)]">
          <button type="button" role="menuitem" onClick={() => add("text")} className={menuItem}>
            <ListPlus className="size-4 text-primary" aria-hidden="true" />Add a task
          </button>
          <button type="button" role="menuitem" onClick={() => add("photo")} className={menuItem}>
            <Camera className="size-4 text-primary" aria-hidden="true" />Add a photo
          </button>
        </div>
      )}
      <form onSubmit={submit} className="flex h-[54px] items-center gap-1 rounded-full border border-line bg-white pl-1.5 pr-2.5 shadow-[0_6px_20px_rgba(16,35,55,0.08)] focus-within:border-primary">
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          aria-label="Add a task or photo"
          aria-haspopup="menu"
          aria-expanded={adding}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary hover:bg-[#D8EAFC]"
        >
          <Plus className="size-5" aria-hidden="true" />
        </button>
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setChatInput(e.target.value)}
          aria-label="Ask Helm"
          autoComplete="off"
          enterKeyHint="send"
          placeholder="Ask Helm…"
          className="h-full min-w-0 flex-1 bg-transparent pl-1.5 text-base text-navy outline-none placeholder:text-muted md:text-sm"
        />
        <button
          type="button"
          onClick={() => setVoiceOpen(true)}
          disabled={loading}
          aria-label="Speak to Helm"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary hover:bg-[#D8EAFC] disabled:opacity-40"
        >
          <Mic className="size-[18px]" aria-hidden="true" />
        </button>
        <button
          type="submit"
          disabled={!input.trim() || loading}
          aria-label="Send"
          className="grid size-[36px] shrink-0 place-items-center rounded-full bg-primary text-white hover:bg-primary-hover disabled:opacity-40"
        >
          <ArrowUp className="size-[18px]" strokeWidth={2.5} aria-hidden="true" />
        </button>
      </form>
      <VoiceCaptureSheet open={voiceOpen} onClose={() => setVoiceOpen(false)} onSend={handleVoiceSend} />
    </div>
  );
}

/** Phone: the bar on every main page (hidden on /companion and /notebooks which have their own focused composers). Sending opens the chat. */
export function PhoneAskBar() {
  const path = usePathname();
  if (path?.startsWith("/companion") || path?.startsWith("/notebooks")) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-bg from-70% to-transparent px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-5 md:hidden">
      <AskBar onSent={() => openAskHelm()} />
    </div>
  );
}

function ActionCard({
  action,
  messageId,
  index,
  busy,
}: {
  action: ChatAction;
  messageId: string;
  index: number;
  busy: boolean;
}) {
  const canUndo = !action.undone && action.kind !== "deleted";
  return (
    <div className="mt-2 flex items-center gap-3 rounded-2xl border border-line bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(16,35,55,0.03)]">
      <span
        className={`grid size-8 shrink-0 place-items-center rounded-full ${
          action.undone ? "bg-surface-muted text-muted" : "bg-primary-soft text-primary"
        }`}
      >
        <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={`truncate text-[13px] font-semibold ${action.undone ? "text-muted line-through" : "text-navy"}`}>
          {action.title}
        </p>
        {action.subtitle && <p className="truncate text-[11px] text-muted">{action.subtitle}</p>}
      </div>
      {canUndo ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void undoChatAction(messageId, index)}
          className="min-h-8 shrink-0 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary hover:bg-[#D8EAFC] disabled:opacity-40"
        >
          {busy ? "Undoing…" : "Undo"}
        </button>
      ) : (
        <span className="shrink-0 text-[11px] font-medium text-muted">
          {action.undone ? "Undone" : "Done"}
        </span>
      )}
    </div>
  );
}

function ProposalCard({ proposal, busy }: { proposal: ChatProposal; busy: boolean }) {
  const isDelete = proposal.kind === "delete_task";
  const isReplan = proposal.kind === "replan_day";
  const eyebrow = isDelete ? "DELETE A TASK" : isReplan ? "REPLAN TODAY" : "CHANGE MULTIPLE TASKS";
  const approveLabel = isDelete ? "Delete" : isReplan ? "Approve replan" : "Approve changes";
  const Icon = isDelete ? Trash2 : isReplan ? Clock : ArrowLeftRight;

  return (
    <article className="space-y-2.5 rounded-[18px] border border-line bg-white p-4 shadow-[0_1px_3px_rgba(16,35,55,0.04)]">
      <p className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] ${isDelete ? "text-[#A12E42]" : "text-primary"}`}>
        <Icon className="size-3.5" aria-hidden="true" />
        {eyebrow}
      </p>
      <h3 className="text-[16px] font-bold leading-snug text-navy">{proposal.title}</h3>
      {proposal.summary && <p className="text-[13px] leading-relaxed text-muted">{proposal.summary}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => void cancelProposal(proposal.id)}
          className="min-h-10 rounded-full bg-surface-muted px-4 text-xs font-semibold text-navy hover:bg-line/70 disabled:opacity-40"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void approveProposal(proposal.id)}
          className={`min-h-10 rounded-full px-4 text-xs font-semibold disabled:opacity-40 ${
            isDelete
              ? "bg-danger-bg text-danger hover:bg-[#FADCE1]"
              : "bg-primary text-white hover:bg-primary-hover"
          }`}
        >
          {busy ? "Applying…" : approveLabel}
        </button>
      </div>
    </article>
  );
}

/** The conversation with its bar underneath, filling whatever holds it. */
export function AskChat({ inputRef, showHero = false }: { inputRef?: React.RefObject<HTMLInputElement | null>; showHero?: boolean }) {
  const { messages, proposals, loading, loadingThread, view, busyIds } = useHelmChat();
  const list = useRef<HTMLDivElement>(null);
  const pending = proposals.filter((p) => p.status === "pending");

  useEffect(() => {
    if (view !== "chat") return;
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length, loading, pending.length, view]);

  if (view === "approvals") {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-bg">
        <div className="flex shrink-0 items-center gap-3 border-b border-line bg-white px-4 py-3">
          <button
            type="button"
            onClick={() => setChatView("chat")}
            aria-label="Back to chat"
            className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-white text-navy hover:bg-surface-muted"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold leading-5 text-navy">Approvals</h2>
            <p className="text-xs text-muted">Review before Helm makes a change</p>
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {pending.length === 0 ? (
            <div className="rounded-2xl border border-line bg-white p-5 text-center text-sm text-muted">
              All caught up—no changes waiting for approval.
            </div>
          ) : (
            pending.map((p) => <ProposalCard key={p.id} proposal={p} busy={!!busyIds[`prop:${p.id}`]} />)
          )}
        </div>
        <div className="shrink-0 bg-bg px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-1">
          <AskBar inputRef={inputRef} />
        </div>
      </div>
    );
  }

  const art = showHero ? artOf(today()) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={list} role="log" aria-label="Conversation with Helm" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 text-sm">
        {art && (
          <div
            className="relative overflow-hidden rounded-[22px] bg-navy bg-cover bg-center px-5 py-5 text-white"
            style={{ backgroundImage: `linear-gradient(125deg, rgba(23,101,192,0.88) 0%, rgba(16,35,55,0.82) 100%), url(/brand/today/${art.name}.jpg)` }}
          >
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#9CCFFF]">Today&apos;s thread</p>
            <p className="mt-1 text-[23px] font-bold leading-tight tracking-[-0.02em]">Let&apos;s make a plan.</p>
            <p className="mt-1 text-xs text-white/85">Ask about your day or capture something new.</p>
          </div>
        )}

        {messages.length === 0 && !loadingThread && (
          <div className="rounded-2xl bg-primary-soft px-4 py-3 text-[13px] leading-relaxed text-navy">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.08em] text-primary">Helm · Today</p>
            <p>Tell me what to add, move, complete, or replan. Small edits apply with Undo; deletes and multi-task changes ask first.</p>
          </div>
        )}

        {messages.length > 0 && (
          <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted">Today</p>
        )}

        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <p className="max-w-[86%] whitespace-pre-wrap break-words rounded-[20px] bg-primary px-4 py-2.5 text-[13px] leading-relaxed text-white">
                {m.text}
              </p>
            </div>
          ) : (
            <div key={m.id} className="flex items-start gap-2.5">
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-primary text-white">
                <HelmCompass className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-primary">Helm</p>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-navy">
                  {m.text}
                </p>
                {(m.actions ?? []).map((act, idx) => (
                  <ActionCard
                    key={`${m.id}-${idx}`}
                    action={act}
                    messageId={m.id}
                    index={idx}
                    busy={!!busyIds[`undo:${m.id}:${idx}`]}
                  />
                ))}
              </div>
            </div>
          ),
        )}

        {pending.length > 0 && (
          <button
            type="button"
            onClick={() => setChatView("approvals")}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-2.5 text-left shadow-[0_1px_3px_rgba(16,35,55,0.04)] hover:border-primary/40"
          >
            <span className="text-sm font-bold text-navy">Approvals</span>
            <span className="flex items-center gap-2">
              <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">
                {pending.length} pending
              </span>
              <ChevronRight className="size-4 text-primary" aria-hidden="true" />
            </span>
          </button>
        )}

        {loading && (
          <div role="status" className="text-xs text-muted">
            <HelmWorkingLabel label="Helm is thinking…" />
          </div>
        )}
      </div>

      <div className="shrink-0 space-y-2 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-1">
        <div className="flex flex-wrap gap-2 px-1">
          <button
            type="button"
            disabled={loading}
            onClick={() => void sendToHelm(WHATS_NEXT)}
            className="h-9 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-primary hover:bg-primary-soft disabled:opacity-40"
          >
            What&apos;s next?
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void replanMyDay()}
            className="h-9 rounded-full border border-line bg-white px-3.5 text-xs font-semibold text-primary hover:bg-primary-soft disabled:opacity-40"
          >
            Replan my day
          </button>
        </div>
        <AskBar inputRef={inputRef} />
      </div>
    </div>
  );
}

export function AskTitle({
  subtitle = "Pilot · your planner, in conversation",
  onNavigate,
}: { subtitle?: string; onNavigate?: () => void } = {}) {
  return (
    <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-primary text-white">
          <HelmCompass className="size-4" />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block text-[15px] font-bold text-navy">Ask Helm</span>
          <span className="block truncate text-[11px] font-normal text-muted">{subtitle}</span>
        </span>
      </span>
      <Link
        href="/companion"
        onClick={onNavigate}
        className="shrink-0 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary-soft"
      >
        Channels →
      </Link>
    </span>
  );
}
