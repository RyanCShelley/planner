"use client";

import { useEffect, useRef, useState } from "react";
import { db, mutate, openTodaysEntry, patchTableRows, tickStartStep } from "@/lib/data";
import { today } from "@/lib/dates";
import { reflectTurn, reflectWrite } from "@/lib/integrations";
import { isBrowserOffline, offlineQueue } from "@/lib/offline-queue";
import {
  addAnswer, answered, applyWriteUp, currentPrompt, isFull, isSaved, MAX_MESSAGE, openingChat, plainTurn, reflectionFields,
} from "@/lib/reflect";
import { useUnfinished } from "@/lib/unfinished";
import type { Note, NoteField, Notebook, ReflectionTurn } from "@/lib/types";

type Talk = { fields: NoteField[]; chat: ReflectionTurn[] };
type Patch = Partial<Talk> & { title?: string };

const titleDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// What he said is kept on this device until the database has it, so a dropped connection never loses it.
const readUnsent = (key: string): Talk | null => {
  try {
    const kept = JSON.parse(window.localStorage.getItem(key) ?? "null");
    return Array.isArray(kept?.fields) && Array.isArray(kept?.chat) ? kept : null;
  } catch {
    return null;
  }
};
const keepUnsent = (key: string, talk: Talk | null) => {
  try {
    if (talk) window.localStorage.setItem(key, JSON.stringify(talk));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage is full or blocked: the database copy still saves.
  }
};

/**
 * One notebook entry, talked through with Helm. Every message is saved to the day's entry as it is sent (the entry is
 * made with the first one); save() has Helm write the conversation up. Mount it once its notebook and notes are loaded.
 */
export function useReflection({ book, note, day, onTalk }: { book: Notebook; note: Note | null; day: string; onTalk?: () => void }) {
  const unsentKey = `helm:reflection:${note && note.entry_date !== day ? note.id : `${book.id}:${day}`}`;
  const [start] = useState(() => {
    const unsent = readUnsent(unsentKey);
    const fields = reflectionFields(unsent?.fields ?? note?.fields, book);
    const kept = unsent?.chat ?? note?.chat ?? [];
    return {
      unsent: unsent !== null,
      fields,
      chat: kept.length ? kept : openingChat(fields),
      // Entries written before conversations open as the note they are.
      talking: kept.length ? !isSaved(kept) : !answered(fields),
    };
  });
  const [fields, setFields] = useState(start.fields);
  const [chat, setChat] = useState(start.chat);
  const [talking, setTalking] = useState(start.talking);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<"thinking" | "saving" | null>(null);
  const [status, setStatus] = useState<"saving" | "saved" | "offline" | "unsent" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Messages save as they are sent; what is still in the box, or on its way, is not.
  useUnfinished(!!draft.trim() || busy !== null || status === "saving");

  const noteId = useRef(note?.id ?? null);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef<Patch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ticked = useRef(false);

  async function write(patch: Patch): Promise<boolean> {
    if (isBrowserOffline()) {
      const id = noteId.current;
      if (!id) {
        setStatus("unsent");
        return false;
      }
      patchTableRows<Note>("notes", (rows) =>
        rows.map((n) => (n.id === id ? { ...n, ...patch, updated_at: new Date().toISOString() } : n)),
      );
      offlineQueue.enqueueUpdateNote(id, patch);
      setStatus("offline");
      return true;
    }
    setStatus("saving");
    noteId.current ??= await openTodaysEntry(book, day, titleDate(day));
    const ok = noteId.current !== null && (await mutate(db().from("notes").update(patch).eq("id", noteId.current), "notes"));
    setStatus(ok ? "saved" : "unsent");
    if (ok && patch.fields && !ticked.current && day === today() && (note?.entry_date ?? day) === day && answered(patch.fields)) {
      ticked.current = true;
      if (book.key === "devotional" || book.key === "growth") await tickStartStep(book.key);
    }
    return ok;
  }

  /** Save now, after any write already under way, so the newest always lands last. */
  function persist(patch: Patch): Promise<boolean> {
    clearTimeout(timer.current);
    const next = { ...pending.current, ...patch };
    pending.current = {};
    const talk = next.fields || next.chat ? { fields: next.fields ?? fields, chat: next.chat ?? chat } : null;
    if (talk) keepUnsent(unsentKey, talk);
    const run = writes.current.then(() => write(next)).catch(() => {
      setStatus("unsent");
      return false;
    }).then((ok) => {
      if (ok && talk && JSON.stringify(readUnsent(unsentKey)) === JSON.stringify(talk)) keepUnsent(unsentKey, null);
      return ok;
    });
    writes.current = run;
    return run;
  }

  const persistRef = useRef(persist);
  persistRef.current = persist;
  /** Save typing in the note shortly after it stops. */
  function persistSoon(patch: Patch) {
    pending.current = { ...pending.current, ...patch };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void persistRef.current({}), 550);
  }

  // Send anything a lost connection left behind: on opening, and when the connection returns.
  useEffect(() => {
    const flush = () => {
      const unsent = readUnsent(unsentKey);
      if (unsent && !isBrowserOffline()) void persistRef.current(unsent);
    };
    if (start.unsent) flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [unsentKey, start.unsent]);

  /** What he typed or spoke, filed under the prompt being discussed. Null when it can't be sent as it is. */
  function sayDraft(): Talk | null {
    const text = draft.trim();
    if (text.length > MAX_MESSAGE) {
      setNotice("That's a long one. Send it in two parts.");
      return null;
    }
    const q = currentPrompt(chat, fields);
    const next: Talk = { fields: addAnswer(fields, q, text), chat: [...chat, { role: "me", text, q }] };
    setFields(next.fields);
    setChat(next.chat);
    setDraft("");
    onTalk?.();
    return next;
  }

  async function send() {
    if (busy || !draft.trim() || full) return;
    setNotice(null);
    const said = sayDraft();
    if (!said) return;
    setBusy("thinking");
    void persist(said);
    let reply = plainTurn(said.fields);
    if (book.ai_read) {
      try {
        const turn = await reflectTurn(book.id, said.fields, said.chat);
        const q = turn.question === null ? currentPrompt(said.chat, said.fields) : said.fields[turn.question]?.q;
        reply = { role: "helm", text: turn.reply, q };
      } catch {
        setNotice("Helm can't reply right now, so here's your next question. Your words are kept.");
      }
    }
    const withReply = [...said.chat, reply];
    setChat(withReply);
    setBusy(null);
    void persist({ fields: said.fields, chat: withReply });
  }

  /** Save the conversation as the entry: Helm writes it up from his words, or his words are kept as he said them. */
  async function save() {
    if (busy) return;
    setNotice(null);
    let talk: Talk | null = { fields, chat };
    if (draft.trim()) talk = sayDraft();
    if (!talk) return;
    setBusy("saving");
    let written = talk.fields;
    if (book.ai_read) {
      try {
        written = applyWriteUp(talk.fields, await reflectWrite(book.id, talk.fields, talk.chat));
      } catch {
        setNotice("Helm couldn't write it up right now, so this is what you said, word for word.");
      }
    }
    const done: Talk = { fields: written, chat: [...talk.chat, { role: "saved", text: new Date().toISOString() }] };
    setFields(done.fields);
    setChat(done.chat);
    setTalking(false);
    await persist(done);
    setBusy(null);
  }

  /** Pick the conversation back up from the saved note. */
  function keepTalking() {
    setNotice(null);
    if (isSaved(chat)) setChat([...chat, { role: "helm", text: "What else is on your mind?", q: currentPrompt(chat, fields) }]);
    setTalking(true);
  }

  /** Back to the saved entry without adding anything. */
  function stopTalking() {
    setChat(chat.slice(0, lastSaved + 1));
    setTalking(false);
  }

  function editAnswer(index: number, a: string) {
    const next = fields.map((f, i) => (i === index ? { ...f, a } : f));
    setFields(next);
    persistSoon({ fields: next });
  }

  const full = isFull(chat, fields);
  const lastSaved = chat.findLastIndex((t) => t.role === "saved");
  // He has said something since the entry was last saved.
  const unsaved = talking && (draft.trim() !== "" || chat.slice(lastSaved + 1).some((t) => t.role === "me"));
  return {
    book, fields, chat, draft, busy, status, notice, full, talking,
    unsaved,
    /** Talking again after saving, with nothing new said yet. */
    canStop: talking && lastSaved >= 0 && !unsaved,
    setDraft, send, save, keepTalking, stopTalking, editAnswer,
    rename: (title: string) => persistSoon({ title }),
  };
}

export type Reflection = ReturnType<typeof useReflection>;
