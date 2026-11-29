"use client";

import { useEffect, useState } from "react";
import { askHelm } from "@/lib/integrations";
import { HelmMark } from "./helm-mark";

type Message = { role: "user" | "assistant"; text: string };

export function AskHelmDrawer({
  open,
  initialPrompt,
  onClose,
}: {
  open: boolean;
  initialPrompt?: string;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && initialPrompt) {
      setInput(initialPrompt);
    }
  }, [open, initialPrompt]);

  if (!open) return null;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = input.trim();
    if (!q || loading) return;
    setMessages((m) => [...m, { role: "user", text: q }]);
    setInput("");
    setLoading(true);
    try {
      const answer = await askHelm(q);
      setMessages((m) => [...m, { role: "assistant", text: answer }]);
    } catch (err) {
      const detail = err instanceof Error && err.message ? err.message : "Unable to reach Helm AI right now.";
      setMessages((m) => [...m, { role: "assistant", text: detail }]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0B2436]/30" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-[#E4E7E5] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E4E7E5] bg-[#F8F8F6] px-5 py-3.5">
          <div className="flex items-center gap-2 font-semibold text-[#0B2436]">
            <HelmMark className="h-5 w-7 text-[#0B2436]" />
            <span>Ask Helm</span>
            <span className="rounded bg-[#B69B6C] px-1.5 py-0.5 text-[10px] font-bold italic text-[#0B2436]">AI</span>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Ask Helm"
            className="rounded-md border border-[#E4E7E5] bg-white px-2.5 py-1 text-xs text-[#64716D] hover:text-[#0B2436]"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
          {messages.length === 0 && (
            <div className="rounded-xl border border-[#E4E7E5] bg-[#FAFAF8] p-4 leading-relaxed text-[#64716D]">
              Ask over your notes, quotes, projects, or schedule. Helm answers questions and suggests next steps without editing or scheduling anything without your approval.
            </div>
          )}
          {messages.map((m, i) => (
            <div
              key={i}
              className={`whitespace-pre-wrap rounded-xl px-3.5 py-2.5 leading-relaxed ${
                m.role === "user"
                  ? "ml-8 bg-[#1F4D45] text-white"
                  : "mr-6 border border-[#E4E7E5] bg-[#F8F8F6] text-[#252825]"
              }`}
            >
              {m.text}
            </div>
          ))}
          {loading && <div className="text-xs text-[#64716D]">Thinking…</div>}
        </div>

        <form onSubmit={onSubmit} className="flex gap-2 border-t border-[#E4E7E5] bg-[#FAFAF8] p-3">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask over your notes & tasks…"
            className="flex-1 rounded-lg border border-[#E4E7E5] bg-white px-3 py-2 text-sm text-[#252825] outline-none focus:border-[#1F4D45]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="rounded-lg bg-[#1F4D45] px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            Send
          </button>
        </form>
      </aside>
    </div>
  );
}
