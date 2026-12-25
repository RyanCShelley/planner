import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addAnswer, applyWriteUp, currentPrompt, DEVOTIONAL_PROMPTS, isFull, isSaved, normalizeEntryFields, openingChat, plainTurn, reflectionFields,
} from "./reflect.ts";
import type { ReflectionTurn } from "./types.ts";

const devotional = { key: "devotional" as const, prompts: DEVOTIONAL_PROMPTS };
const growth = { key: "growth" as const, prompts: ["What did I read, hear or practice?", "Key idea", "How I'll use it"] };

test("a new conversation opens with the first prompt, spoken to him", () => {
  const fields = reflectionFields([], devotional);
  assert.deepEqual(fields.map((f) => f.q), DEVOTIONAL_PROMPTS);
  assert.deepEqual(openingChat(fields), [{ role: "helm", text: "What did you read today?", q: "What did I just read?" }]);
});

test("answers from the old form become the start of the conversation, and the next open prompt is asked", () => {
  const fields = reflectionFields([{ q: "Key idea", a: "Systems beat goals" }], { ...growth, prompts: [] });
  assert.deepEqual(openingChat(fields).map((t) => t.role), ["helm", "me", "helm"]);
  const partly = growth.prompts.map((q, i) => ({ q, a: i === 0 ? "Atomic Habits" : "" }));
  assert.equal(openingChat(partly).at(-1)?.q, "Key idea");
});

test("what he says is filed under the prompt Helm last asked about, and follow-ups are added to it", () => {
  let fields = reflectionFields([], growth);
  const chat: ReflectionTurn[] = [{ role: "helm", text: "What's the key idea?", q: "Key idea" }, { role: "me", text: "Start small", q: "Key idea" }];
  assert.equal(currentPrompt(chat, fields), "Key idea");
  fields = addAnswer(addAnswer(fields, "Key idea", "Start small"), "Key idea", "Every day");
  assert.equal(fields[1].a, "Start small\nEvery day");
  assert.equal(fields[0].a, "");
  // A reply without a known prompt keeps the last one; with none at all, the first open prompt is used.
  assert.equal(currentPrompt([...chat, { role: "helm", text: "Say more?" }], fields), "Key idea");
  assert.equal(currentPrompt([], fields), growth.prompts[0]);
});

test("without AI, Helm asks each open prompt and then offers to save", () => {
  const fields = reflectionFields([], growth);
  assert.equal(plainTurn(fields).q, growth.prompts[0]);
  const done = plainTurn(fields.map((f) => ({ ...f, a: "x" })));
  assert.match(done.text, /save it/);
});

test("a write-up never blanks out what he said, and one of the wrong length is ignored", () => {
  const fields = [{ q: "a", a: "mine" }, { q: "b", a: "" }];
  assert.deepEqual(applyWriteUp(fields, ["", "tidy"]), [{ q: "a", a: "mine" }, { q: "b", a: "tidy" }]);
  assert.equal(applyWriteUp(fields, ["only one"]), fields);
});

test("saved and full conversations", () => {
  assert.equal(isSaved([{ role: "me", text: "x" }, { role: "saved", text: "2026-12-24" }]), true);
  assert.equal(isSaved([{ role: "saved", text: "2026-12-24" }, { role: "helm", text: "More?" }]), false);
  assert.equal(isFull([{ role: "me", text: "x".repeat(8000) }], []), false);
  assert.equal(isFull([{ role: "me", text: "x".repeat(31_000) }], []), true);
});

test("Devotional entries keep all four prompts, the old third prompt's answer and prompts he added", () => {
  const old = [{ q: "What do I need to change?", a: "Slow down" }, { q: "Song", a: "Be Thou My Vision" }];
  assert.deepEqual(normalizeEntryFields(old, devotional), [
    { q: "What did I just read?", a: "" }, { q: "What stuck out?", a: "" },
    { q: "How does this apply to me?", a: "Slow down" }, { q: "Prayer", a: "" }, { q: "Song", a: "Be Thou My Vision" },
  ]);
  // A prompt he added to the notebook keeps its answer.
  const custom = { key: "devotional" as const, prompts: [...DEVOTIONAL_PROMPTS, "Song"] };
  assert.equal(normalizeEntryFields(old, custom).at(-1)?.a, "Be Thou My Vision");
});
