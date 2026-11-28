"use client";

import { useState } from "react";
import { askHelm } from "@/lib/integrations";

type Message = { role: "user" | "assistant"; text: string };

export function AskHelmDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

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
    } catch {
      setMessages((m) => [...m, { role: "assistant", text: "Unable to reach Helm AI right now. Check ANTHROPIC_API_KEY in Vercel." }]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0B2436]/30" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-line bg-bg shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line bg-surface px-5 py-3.5">
          <div className="flex items-center gap-2 font-semibold text-heading">
            <img src="/brand/helm-mark.png" alt="" className="h-5 w-5 object-contain" />
            Ask Helm
          </div>
          <button
            onClick={onClose}
            aria-label="Close Ask Helm"
            className="rounded-md border border-line bg-bg px-2.5 py-1 text-xs text-muted hover:text-text"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
          {messages.length === 0 && (
            <div className="rounded-lg border border-line bg-surface p-3.5 text-muted">
              Ask over your tasks, projects, and notes. Helm answers questions and suggests next steps without editing or scheduling anything on its own.
            </div>
          )}
          {messages.map((m, i) => (
            <div
              key={i}
              className={`rounded-lg px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap ${
                m.role === "user"
                  ? "ml-8 bg-button text-white"
                  : "mr-6 border border-line bg-surface text-text"
              }`}
            >
              {m.text}
            </div>
          ))}
          {loading && <div className="text-xs text-muted">Thinking…</div>}
        </div>

        <form onSubmit={onSubmit} className="flex gap-2 border-t border-line p-3">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask anything…"
            className="flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-button"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="rounded-lg bg-button px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            Send
          </button>
        </form>
      </aside>
    </div>
  );
}
