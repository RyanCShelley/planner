import assert from "node:assert/strict";
import test from "node:test";
import { CHATGPT_MAX, chatGptPack, contextChars } from "./about.ts";

test("the ChatGPT pack splits sections into the two boxes", () => {
  const p = chatGptPack({ who: "Agency owner.", matters: "Faithfulness.", work: "Ends at 4.", lately: "Small steps.", instructions: "Be direct." });
  assert.equal(p.about, "Agency owner.\n\nFaithfulness.\n\nLately: Small steps.");
  assert.equal(p.respond, "Ends at 4.\n\nBe direct.");
});

test("long text is trimmed at a sentence to fit the box", () => {
  const long = "One sentence here. ".repeat(120);
  const p = chatGptPack({ who: long });
  assert.ok(p.about.length <= CHATGPT_MAX);
  assert.ok(p.about.endsWith(".…"));
  assert.equal(chatGptPack({}).about, "");
});

test("context size counts approved text", () => {
  assert.equal(contextChars({ who: " ab ", instructions: "c" }), 3);
});
