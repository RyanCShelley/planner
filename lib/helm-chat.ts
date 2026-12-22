"use client";

// The Ask Helm conversation, shared by the bar at the bottom of the phone, the chat panel and the Today panel, so a
// question typed in one place shows in the others. Kept while the app is open; saved history is part 3.

import { useSyncExternalStore } from "react";
import { askHelm } from "./integrations";

export type ChatMessage = { role: "user" | "assistant"; text: string };
type Chat = { messages: ChatMessage[]; input: string; loading: boolean };

const EMPTY: Chat = { messages: [], input: "", loading: false };
let chat = EMPTY;
const listeners = new Set<() => void>();
const set = (patch: Partial<Chat>) => {
  chat = { ...chat, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const useHelmChat = () => useSyncExternalStore(subscribe, () => chat, () => EMPTY);
export const setChatInput = (input: string) => set({ input });
export const addToChat = (message: ChatMessage) => set({ messages: [...chat.messages, message] });

/** Ask Helm. The draft is cleared only for the question that was sent from it. */
export async function sendToHelm(question: string) {
  const text = question.trim();
  if (!text || chat.loading) return;
  set({ messages: [...chat.messages, { role: "user", text }], loading: true, input: chat.input.trim() === text ? "" : chat.input });
  try {
    addToChat({ role: "assistant", text: await askHelm(text) });
  } catch (e) {
    addToChat({ role: "assistant", text: e instanceof Error && e.message ? e.message : "Helm can't be reached right now. Try again." });
  } finally {
    set({ loading: false });
  }
}
