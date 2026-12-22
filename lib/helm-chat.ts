"use client";

// Ask Helm persistent daily conversation (Part 3): shared by the phone bar, the chat drawer,
// and the Today docked panel. Loads today's saved thread, applies small edits with Undo,
// and holds deletes / bulk edits / replans in server-backed Approval cards.

import { useSyncExternalStore } from "react";
import { changed, subscribeTable } from "./data";
import { today } from "./dates";
import {
  approveProposalApi,
  cancelProposalApi,
  fetchTodayChat,
  postChatMessage,
  postChatUndo,
} from "./integrations";
import type { ChatAction, ChatMessageRecord, ChatProposal, ChatThread } from "./types";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  originalTranscript?: string | null;
  actions?: ChatAction[];
  model?: string | null;
  pending?: boolean;
};

type ChatState = {
  day: string | null;
  thread: ChatThread | null;
  messages: ChatMessage[];
  proposals: ChatProposal[];
  input: string;
  loading: boolean;
  loadingThread: boolean;
  view: "chat" | "approvals";
  busyIds: Record<string, boolean>;
};

const EMPTY: ChatState = {
  day: null,
  thread: null,
  messages: [],
  proposals: [],
  input: "",
  loading: false,
  loadingThread: false,
  view: "chat",
  busyIds: {},
};

let state: ChatState = EMPTY;
let unsubRealtime: (() => void) | null = null;
let loadSeq = 0;
const listeners = new Set<() => void>();

const set = (patch: Partial<ChatState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

const toUi = (m: ChatMessageRecord): ChatMessage => ({
  id: m.id,
  role: m.role,
  text: m.content,
  originalTranscript: m.original_transcript,
  actions: m.actions ?? [],
  model: m.model,
});

export async function loadTodayChat(force = false) {
  const day = today();
  if (!force && state.day === day && state.thread) return;
  const mine = ++loadSeq;
  if (!state.thread || state.day !== day) set({ loadingThread: true, day });
  try {
    const res = await fetchTodayChat(day);
    if (mine !== loadSeq) return;
    set({
      day,
      thread: res.thread,
      messages: res.messages.map(toUi),
      proposals: res.proposals,
      loadingThread: false,
    });
  } catch {
    if (mine !== loadSeq) return;
    set({ loadingThread: false });
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!unsubRealtime && typeof window !== "undefined") {
    void loadTodayChat();
    const u1 = subscribeTable("chat_messages", () => {
      if (!state.loading) void loadTodayChat(true);
    });
    const u2 = subscribeTable("chat_proposals", () => {
      if (!state.loading) void loadTodayChat(true);
    });
    unsubRealtime = () => {
      u1();
      u2();
    };
  } else if (typeof window !== "undefined" && state.day !== today()) {
    void loadTodayChat();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && unsubRealtime) {
      unsubRealtime();
      unsubRealtime = null;
    }
  };
}

export const useHelmChat = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);
export const setChatInput = (input: string) => set({ input });
export const setChatView = (view: "chat" | "approvals") => set({ view });
export const addToChat = (message: { role: "user" | "assistant"; text: string }) =>
  set({ messages: [...state.messages, { id: `local-${Date.now()}-${Math.random()}`, ...message }] });

export const REPLAN_PROMPT = "Replan my day around my calendar events.";

/** Send a message (or Replan my day request) to Helm and persist it in today's thread. */
export async function sendToHelm(
  question: string,
  opts: { originalTranscript?: string | null; mode?: "chat" | "replan" } = {},
) {
  const text = question.trim();
  if (!text || state.loading) return;
  const day = today();
  const tempId = `pending-${Date.now()}`;
  const optimistic: ChatMessage = {
    id: tempId,
    role: "user",
    text,
    originalTranscript: opts.originalTranscript ?? null,
    pending: true,
  };
  set({
    day,
    view: "chat",
    messages: [...state.messages, optimistic],
    loading: true,
    input: state.input.trim() === text ? "" : state.input,
  });
  try {
    const res = await postChatMessage({
      text,
      original_transcript: opts.originalTranscript ?? null,
      day,
      mode: opts.mode ?? "chat",
    });
    const nextMessages = [
      ...state.messages.filter((m) => m.id !== tempId),
      toUi(res.user_message),
      toUi(res.assistant_message),
    ];
    const nextProposals = res.proposal
      ? [res.proposal, ...state.proposals.filter((p) => p.id !== res.proposal!.id)]
      : state.proposals;
    set({
      thread: res.thread,
      messages: nextMessages,
      proposals: nextProposals,
    });
    if (res.mutated) changed(["items", "item_completions"]);
  } catch (e) {
    const errMsg = e instanceof Error && e.message ? e.message : "Helm can't be reached right now. Try again.";
    set({
      messages: [
        ...state.messages.filter((m) => m.id !== tempId),
        { id: `u-${Date.now()}`, role: "user", text },
        { id: `err-${Date.now()}`, role: "assistant", text: errMsg },
      ],
    });
  } finally {
    set({ loading: false });
  }
}

export const replanMyDay = () => sendToHelm(REPLAN_PROMPT, { mode: "replan" });

/** Undo an immediate task change Helm applied in chat. */
export async function undoChatAction(messageId: string, actionIndex: number) {
  const key = `undo:${messageId}:${actionIndex}`;
  if (state.busyIds[key]) return;
  set({ busyIds: { ...state.busyIds, [key]: true } });
  try {
    const res = await postChatUndo(messageId, actionIndex);
    const updated = toUi(res.message);
    set({
      messages: state.messages.map((m) => (m.id === messageId ? updated : m)),
    });
    changed(["items", "item_completions"]);
  } finally {
    const rest = { ...state.busyIds };
    delete rest[key];
    set({ busyIds: rest });
  }
}

/** Approve a pending delete, multi-task edit, or replan proposal. */
export async function approveProposal(proposalId: string) {
  const key = `prop:${proposalId}`;
  if (state.busyIds[key]) return;
  set({ busyIds: { ...state.busyIds, [key]: true } });
  try {
    const res = await approveProposalApi(proposalId);
    const nextProposals = state.proposals.map((p) => (p.id === proposalId ? res.proposal : p));
    const remainingPending = nextProposals.filter((p) => p.status === "pending").length;
    set({
      proposals: nextProposals,
      view: remainingPending === 0 ? "chat" : state.view,
    });
    changed(["items", "item_completions"]);
    void loadTodayChat(true);
  } finally {
    const rest = { ...state.busyIds };
    delete rest[key];
    set({ busyIds: rest });
  }
}

/** Cancel/dismiss a pending proposal without touching any tasks. */
export async function cancelProposal(proposalId: string) {
  const key = `prop:${proposalId}`;
  if (state.busyIds[key]) return;
  set({ busyIds: { ...state.busyIds, [key]: true } });
  try {
    const res = await cancelProposalApi(proposalId);
    const nextProposals = state.proposals.map((p) => (p.id === proposalId ? res.proposal : p));
    const remainingPending = nextProposals.filter((p) => p.status === "pending").length;
    set({
      proposals: nextProposals,
      view: remainingPending === 0 ? "chat" : state.view,
    });
  } finally {
    const rest = { ...state.busyIds };
    delete rest[key];
    set({ busyIds: rest });
  }
}
