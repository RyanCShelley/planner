// Run with: node --experimental-strip-types --test lib/voice.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { audioFileName, keptMessage, problemFromMicrophone, problemFromResponse, problemMessage, type VoiceProblemCode } from "./voice.ts";

test("a recording is named by its real type: an iPhone's MP4 is never called webm", () => {
  assert.equal(audioFileName("audio/mp4"), "capture.m4a");
  assert.equal(audioFileName("audio/mp4;codecs=mp4a.40.2"), "capture.m4a");
  assert.equal(audioFileName("audio/webm;codecs=opus"), "capture.webm");
  assert.equal(audioFileName("audio/ogg; codecs=opus"), "capture.ogg");
  assert.equal(audioFileName(""), "capture");
});

test("the server's own reason wins over the status", () => {
  assert.equal(problemFromResponse(503, { detail: { code: "not_set_up", message: "…" } }), "not_set_up");
  assert.equal(problemFromResponse(502, { detail: { code: "service_down" } }), "service_down");
  assert.equal(problemFromResponse(415, { detail: { code: "unreadable" } }), "unreadable");
  assert.equal(problemFromResponse(401, { detail: "Invalid token" }), "signed_out");
  assert.equal(problemFromResponse(413, null), "too_long"); // Vercel's own limit answers without JSON
  assert.equal(problemFromResponse(429, { detail: "…" }), "too_many");
  assert.equal(problemFromResponse(504, { detail: { code: "something new" } }), "service_down");
});

test("microphone errors say what is wrong with the microphone", () => {
  const named = (name: string) => problemFromMicrophone(Object.assign(new Error(), { name }));
  assert.equal(named("NotAllowedError"), "permission");
  assert.equal(named("NotFoundError"), "no_microphone");
  assert.equal(named("NotReadableError"), "microphone_busy");
  assert.equal(problemFromMicrophone(undefined), "microphone_busy");
});

test("no two reasons read the same, and a kept recording is only claimed when there is one", () => {
  const codes: VoiceProblemCode[] = ["permission", "no_microphone", "microphone_busy", "unsupported", "nothing_heard", "not_set_up",
    "service_down", "unreadable", "offline", "too_long", "too_many", "signed_out"];
  assert.equal(new Set(codes.map((c) => problemMessage(c))).size, codes.length);
  assert.doesNotMatch(problemMessage("service_down"), /kept/);
  assert.match(problemMessage("service_down", { kept: true }), /Your recording is kept\.$/);
  assert.match(problemMessage("permission", { apple: true }), /Safari, Microphone/);
});

test("a recording left behind says when it was made", () => {
  assert.match(keptMessage([{ at: Date.now() }]), /^Your recording from \d{1,2}:\d\d [AP]M isn't written down yet\.$/);
  assert.match(keptMessage([{ at: new Date(2026, 0, 2, 15, 4).getTime() }]), /from Jan 2, 3:04 PM/);
  assert.match(keptMessage([{ at: 1 }, { at: 2 }]), /^2 recordings/);
});
