// Run with: node --experimental-strip-types --test lib/palette.test.ts
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { paletteColor } from "./palette.ts";

test("greens, reds, purples, corals and rusts saved earlier are drawn in today's palette", () => {
  assert.equal(paletteColor("#009E91"), "#34526E");
  assert.equal(paletteColor("#8063bc"), "#5B93C7");
  assert.equal(paletteColor("#B42332"), "#755700");
  assert.equal(paletteColor("#D9683C"), "#5B93C7");
  assert.equal(paletteColor("#a8481f"), "#755700");
});

test("a color already in the palette stays as it is", () => {
  assert.equal(paletteColor("#2474C6"), "#2474C6");
});

const root = join(import.meta.dirname, "..");
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Coral, rust, peach and terracotta: hues from red to orange, apart from greys. Gold starts later. */
function isCoral(hex: string) {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (r !== max || max === min) return false;
  const hue = (60 * (g - b)) / (max - min);
  const light = (max + min) / 2;
  const saturation = (max - min) / (1 - Math.abs(2 * light - 1));
  return hue > -20 && hue < 35 && saturation > 0.2;
}

test("no coral or rust is written anywhere in the app", () => {
  assert.ok(["#D9683C", "#A8481F", "#FDF0E8", "#FBC4A8", "#C2603A"].every(isCoral));
  assert.ok(!["#755700", "#FFF6D8", "#E0A800", "#F2C744", "#5B93C7"].some(isCoral));
  const found: string[] = [];
  for (const dir of ["app", "components", "lib"])
    for (const file of readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })) {
      if (!/\.(tsx?|css)$/.test(file) || /palette(\.test)?\.ts$/.test(file) || file.endsWith(".test.ts")) continue;
      readFileSync(join(root, dir, file), "utf8").split("\n").forEach((line, i) => {
        if (line.includes("#EA4335")) return; // Google's own logo on the sign-in button.
        for (const hex of line.match(/#[0-9a-f]{6}\b/gi) ?? []) if (isCoral(hex)) found.push(`${dir}/${file}:${i + 1} ${hex}`);
        if (/\b(?:bg|text|border|from|via|to|ring|fill|stroke)-(?:red|orange|rose|pink)-\d/.test(line)) found.push(`${dir}/${file}:${i + 1} Tailwind color`);
      });
    }
  assert.deepEqual(found, []);
});

test("late and delete stay readable, and Family's blue shows on white", () => {
  const css = readFileSync(join(root, "app/globals.css"), "utf8");
  const token = (name: string) => new RegExp(`--${name}: (#[0-9A-Fa-f]{6})`).exec(css)![1];
  const lum = (hex: string) => {
    const [r, g, b] = rgb(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  assert.ok(contrast(token("danger"), token("danger-bg")) >= 4.5);
  assert.ok(contrast(token("danger"), "#FFFFFF") >= 4.5);
  assert.ok(contrast(token("area-coral"), "#FFFFFF") >= 3); // Icons and marks; its name is always in dark text.
});
