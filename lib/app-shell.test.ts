import assert from "node:assert/strict";
import { test } from "node:test";
import { api, callbackCode } from "./app-shell.ts";

test("on the website, API calls stay on the same site", () => {
  assert.equal(api("/api/items"), "/api/items");
});

test("only Helm's own sign-in address yields a code", () => {
  assert.equal(callbackCode("app.holdthehelm.ios://auth/callback?code=abc-1"), "abc-1");
  assert.equal(callbackCode("app.holdthehelm.ios://auth/callback?code=abc#x"), "abc");
  assert.equal(callbackCode("app.holdthehelm.ios://auth/callback?error=access_denied"), null);
  assert.equal(callbackCode("app.holdthehelm.ios://auth/callbackx?code=abc"), null);
  assert.equal(callbackCode("https://example.com/auth/callback?code=abc"), null);
});
