// Devotional and Personal development as a conversation (0063). His words are filed under the notebook's prompts as
// he talks, so the entry is complete even if Helm's AI is off, offline or he never taps Save. Saving asks Helm to
// tidy those answers; the whole conversation stays on the entry either way.

import type { NoteField, Notebook, ReflectionTurn } from "./types";

export const MAX_MESSAGE = 8000;
/** Kept under the database's limits for `fields` (40,000 bytes) and `chat` (60,000), with room for one more message. */
const FULL_AT = 30_000;

export const DEVOTIONAL_PROMPTS = ["What did I just read?", "What stuck out?", "How does this apply to me?", "Prayer"];
const LEGACY_PROMPT_3 = "What do I need to change?";

/** The notebooks that are talked through instead of filled in. */
export const isTalkedThrough = (book: Pick<Notebook, "key"> | null | undefined) =>
  book?.key === "devotional" || book?.key === "growth";

/** Keep Devotional entries aligned with all four Morning ritual prompts, preserving saved answers. */
export function normalizeEntryFields(
  existing: NoteField[] | null | undefined,
  book: Pick<Notebook, "key" | "prompts"> | null,
): NoteField[] {
  const saved = existing ?? [];
  if (book?.key !== "devotional") return saved;
  const byQ = new Map<string, string>();
  const extras: NoteField[] = [];
  const coreSet = new Set<string>([...DEVOTIONAL_PROMPTS, LEGACY_PROMPT_3]);
  for (const f of saved) {
    if (f.q === LEGACY_PROMPT_3) {
      if (!byQ.get("How does this apply to me?")) byQ.set("How does this apply to me?", f.a);
    } else if (coreSet.has(f.q)) {
      byQ.set(f.q, f.a);
    } else if (f.q.trim()) {
      extras.push(f);
    }
  }
  const basePrompts =
    book.prompts.length >= DEVOTIONAL_PROMPTS.length
      ? book.prompts.map((p) => (p === LEGACY_PROMPT_3 ? "How does this apply to me?" : p))
      : DEVOTIONAL_PROMPTS;
  const ordered = basePrompts.map((q) => ({ q, a: byQ.get(q) ?? extras.find((f) => f.q === q)?.a ?? "" }));
  const seen = new Set(ordered.map((f) => f.q));
  for (const extra of extras) if (!seen.has(extra.q)) ordered.push(extra);
  return ordered;
}

/** The questions a conversation covers, with any answers already on the entry. */
export function reflectionFields(
  existing: NoteField[] | null | undefined,
  book: Pick<Notebook, "key" | "prompts">,
): NoteField[] {
  const fields = normalizeEntryFields(existing, book);
  if (fields.length) return fields;
  return (book.prompts.length ? book.prompts : ["What's on my mind?"]).map((q) => ({ q, a: "" }));
}

/** How Helm says each built-in prompt out loud. A prompt he wrote himself is asked as written. */
const ASK: Record<string, string> = {
  "What did I just read?": "What did you read today?",
  "What stuck out?": "What stuck out to you?",
  "How does this apply to me?": "How does this apply to you right now?",
  Prayer: "How do you want to pray about this? Write or speak it here.",
  "What did I read, hear or practice?": "What have you been reading, hearing or practicing?",
  "Key idea": "What's the key idea you want to hold on to?",
  "How I'll use it": "How will you use it?",
};
export const askAloud = (q: string) => ASK[q] ?? q;

const ALL_COVERED = "You've covered everything. Add anything else that's on your mind, or save it.";

export const answered = (fields: NoteField[]) => fields.some((f) => f.a.trim());

/** Helm's next line without AI: the next unanswered prompt, or a nudge to save. */
export function plainTurn(fields: NoteField[]): ReflectionTurn {
  const next = fields.find((f) => !f.a.trim());
  return next
    ? { role: "helm", text: askAloud(next.q), q: next.q }
    : { role: "helm", text: ALL_COVERED, q: fields.at(-1)?.q };
}

/** Where a conversation starts. Answers written before (in the old form or the evening review) become its first lines. */
export function openingChat(fields: NoteField[]): ReflectionTurn[] {
  const said = fields
    .filter((f) => f.a.trim())
    .flatMap((f): ReflectionTurn[] => [
      { role: "helm", text: askAloud(f.q), q: f.q },
      { role: "me", text: f.a.trim(), q: f.q },
    ]);
  return [...said, plainTurn(fields)];
}

/** The prompt he is answering now: whichever Helm last asked about. */
export function currentPrompt(chat: ReflectionTurn[], fields: NoteField[]): string {
  const asked = chat.findLast((t) => t.role === "helm" && t.q && fields.some((f) => f.q === t.q))?.q;
  return asked ?? fields.find((f) => !f.a.trim())?.q ?? fields[0].q;
}

/** File what he just said under a prompt, after anything already there. */
export const addAnswer = (fields: NoteField[], q: string, text: string): NoteField[] =>
  fields.map((f) => (f.q === q ? { ...f, a: f.a.trim() ? `${f.a.trimEnd()}\n${text}` : text } : f));

/** Take Helm's write-up, but never let it blank out something he said. */
export const applyWriteUp = (fields: NoteField[], answers: string[]): NoteField[] =>
  answers.length === fields.length ? fields.map((f, i) => ({ ...f, a: answers[i].trim() || f.a })) : fields;

export const isSaved = (chat: ReflectionTurn[]) => chat.at(-1)?.role === "saved";

const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
export const isFull = (chat: ReflectionTurn[], fields: NoteField[]) => Math.max(bytes(chat), bytes(fields)) > FULL_AT;
