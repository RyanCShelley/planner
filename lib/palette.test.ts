// Run with: node --experimental-strip-types --test lib/palette.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { paletteColor } from "./palette.ts";

test("greens, reds and purples saved earlier are drawn in the ocean and sunset palette", () => {
  assert.equal(paletteColor("#009E91"), "#34526E");
  assert.equal(paletteColor("#8063bc"), "#D9683C");
  assert.equal(paletteColor("#B42332"), "#A8481F");
});

test("a color already in the palette stays as it is", () => {
  assert.equal(paletteColor("#2474C6"), "#2474C6");
});
