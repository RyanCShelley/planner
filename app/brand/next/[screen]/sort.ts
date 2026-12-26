// Prototype only. Simple word rules standing in for Skipper, so the dump box answers whatever is typed.
import type { AreaKey, Att, DayKey, Task } from "./data";

const AREAS: [RegExp, AreaKey][] = [
  [/church|pray|bible|small group|worship|pastor|sermon|volunteer|acts\b|retreat/i, "faith"],
  [/dentist|doctor|gym|run|lift|haircut|workout|vitamin|shoes|sleep|physical/i, "fortitude"],
  [/kid|wife|mom|dad|grandma|grandpa|family|dinner|birthday|school|teacher|date night|present|allergy|trip/i, "family"],
  [/work|client|email|invoice|meeting|report|budget|mileage|desk|website|proposal|deck/i, "field"],
];
const DAY: [RegExp, DayKey][] = [[/\btoday\b|\btonight\b/i, "today"], [/\btomorrow\b|\bsaturday\b/i, "sat"], [/\bsunday\b/i, "sun"], [/\bmonday\b/i, "mon"], [/\btuesday\b/i, "tue"], [/\bnext (week|month)\b|\blater\b/i, "later"]];
const VERBS = "call text buy get pick order book change find send email plan fix look renew wrap thank set make schedule replace need grab mail pay return finish".split(" ");
const SMALL = "the a an to for in on of up out at by my our some about new with and or into it is have week last this next i we".split(" ");
const FOOD = /^(milk|eggs|bread|coffee|butter|bananas|paper towels|dog food|batteries|stamps)$/i;

export const dayIn = (s: string) => DAY.find(([re]) => re.test(s))?.[1];
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/(ies|es|s)$/, "") : w));
const small = new Set([...SMALL, ...VERBS].map((w) => words(w)[0]));
const nouns = (s: string) => new Set(words(s).filter((w) => !small.has(w)));

/** same: surely one task said twice. maybe: close enough to ask. */
function alike(a: string, b: string): "same" | "maybe" | null {
  const x = nouns(a), y = nouns(b);
  if (!x.size || !y.size) return null;
  const both = [...x].filter((w) => y.has(w)).length;
  if (!both) return null;
  if (both === x.size && both === y.size) return "same";
  if (both === x.size || both === y.size) return "maybe";
  return words(a)[0] === words(b)[0] ? "maybe" : null;
}
function tidy(raw: string) {
  let t = raw.replace(/^[\s\-•*\d.)]+/, "").replace(/\b(i )?(need|have|want) to\b\s*/i, "").replace(/^(oh |also |and |don't forget( to)? |remember to )+/i, "")
    .replace(/\s*\b(by|on|for)?\s*\b(today|tonight|tomorrow|saturday|sunday|monday|tuesday|next week|next month)\b/gi, "").trim();
  if (FOOD.test(t)) t = `Buy ${t}`;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export type Ask = { task: Task; like: Task };
export type Sorted = { said: number; added: Task[]; same: { said: string; like: string; twice?: boolean }[]; asks: Ask[]; loose: Att[] };
const URLS = /https?:\/\/[^\s,]+|\bwww\.[^\s,]+/gi;
export const linkAtt = (raw: string): Att => {
  const url = /^http/i.test(raw) ? raw : `https://${raw}`;
  let name = raw;
  try { name = new URL(url).hostname.replace(/^www\./, ""); } catch { /* keep what he typed */ }
  return { id: `k${Math.random()}`, kind: "link", url, name };
};
export const linksIn = (s: string) => s.match(URLS) ?? [];
/** A photo or link beside words goes with those words. On its own, Skipper reads it and matches it, or asks. */
export function sortDump(input: string, have: Task[], files: Att[] = []): Sorted {
  const out: Sorted = { said: 0, added: [], same: [], asks: [], loose: [] };
  const beside = new Map<string, Att[]>();
  const loose = [...files];
  const text = input.split("\n").map((line) => {
    const links = linksIn(line);
    if (!links.length) return line;
    const rest = line.replace(URLS, "").trim();
    if (rest) beside.set(rest, links.map(linkAtt)); else loose.push(...links.map(linkAtt));
    return rest;
  }).join("\n");
  const open = have.filter((t) => !t.done);
  text.split(/[\n,;]+|\.\s+|\.$/).map((s) => s.trim()).filter(Boolean).forEach((raw, i) => {
    const title = tidy(raw);
    if (!title) return;
    out.said++;
    const task: Task = { id: `n${Date.now()}${i}`, title, area: AREAS.find(([re]) => re.test(raw))?.[1] ?? "general", day: dayIn(raw) ?? "none", fresh: true, atts: beside.get(raw) };
    const pool = [...open, ...out.added];
    const same = pool.find((t) => alike(title, t.title) === "same");
    if (same) { out.same.push({ said: raw, like: same.title, twice: !!same.fresh }); return; }
    const maybe = pool.find((t) => alike(title, t.title) === "maybe");
    if (maybe) out.asks.push({ task, like: maybe }); else out.added.push(task);
  });
  const fresh = [...out.added, ...out.asks.map((a) => a.task)];
  for (const a of loose) {
    const about = nouns(a.name.replace(/\.\w+$/, ""));
    const hit = fresh.length === 1 ? fresh[0] : fresh.find((t) => [...nouns(t.title)].some((w) => about.has(w)));
    if (hit) hit.atts = [...(hit.atts ?? []), a];
    else if (fresh.length) out.loose.push(a);
    else { const t: Task = { id: `f${a.id}`, title: a.kind === "link" ? `Read ${a.name}` : "Look at this photo", area: "general", day: "none", fresh: true, atts: [a] }; out.added.push(t); out.said++; }
  }
  return out;
}
export const EXAMPLE = "dentist\nmilk\nchange the air filter\nemail Mark about the retreat\nrunning shoes by Tuesday https://www.runnersworld.com/best-shoes\nflowers\nreturn the kids' library books by monday\nmilk";
