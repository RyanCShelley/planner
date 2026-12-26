"use client";
// Prototype only. Backgrounds under test: a gradient per area, one blue, or a picture made for the card.
// The pictures are drawn stand-ins for what an image model would return.
import { useSyncExternalStore } from "react";
import type { AreaKey } from "./data";

export type Look = "area" | "blue" | "picture";
export type Mood = "dawn" | "day" | "night";
export type Pic = { scene: Scene; mood: Mood };
export type Scene = "ship" | "road" | "lake" | "lighthouse" | "book" | "home" | "peak" | "dock" | "oak" | "field" | "stars";

// One light, falling off in five steps: hot, glow, bridge, body, base. Blues and greys only.
const WASH: Record<AreaKey | "blue", [string, string, string, string, string]> = {
  faith: ["#F4F8FC", "#C3D6E8", "#7FA3C6", "#2F62A0", "#0B2647"],
  fortitude: ["#E0F2FF", "#86C8FB", "#3591EA", "#0F62B8", "#06264B"],
  family: ["#E3EDF7", "#9DB9D6", "#5F86AE", "#2A5486", "#0A2340"],
  field: ["#F3F7FB", "#B7CADB", "#6D8CAA", "#33557A", "#0C1F34"],
  general: ["#EAF4FF", "#A5C9EF", "#5C8EC8", "#295A97", "#0D2546"],
  blue: ["#DDEFFF", "#7DBCF8", "#3389E2", "#1765C0", "#0A2A52"],
};
const uri = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
// The light moves with the card, so neighbours in one area are related, not identical.
const LIGHT = [[92, -12], [106, -4], [70, -20], [104, -14], [82, -8]];

export function wash(area: AreaKey, seed = 0, blue = false) {
  const c = WASH[blue ? "blue" : area];
  const [x, y] = LIGHT[seed % LIGHT.length];
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><defs>
<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="${x * 8}" cy="${y * 6}" r="800"><stop offset="0" stop-color="${c[0]}"/><stop offset=".2" stop-color="${c[1]}"/><stop offset=".4" stop-color="${c[2]}"/><stop offset=".64" stop-color="${c[3]}"/><stop offset="1" stop-color="${c[4]}"/></radialGradient>
<linearGradient id="d" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${c[4]}" stop-opacity=".92"/><stop offset=".38" stop-color="${c[4]}" stop-opacity=".6"/><stop offset=".72" stop-color="${c[4]}" stop-opacity="0"/></linearGradient></defs><rect width="800" height="600" fill="url(#g)"/><rect width="800" height="600" fill="url(#d)"/></svg>`);
}

// sky top, sky low, light, far, middle, near
const TONE: Record<Mood, [string, string, string, string, string, string]> = {
  dawn: ["#2F78C8", "#FBC9A8", "#FFF1D2", "#7E9FD0", "#2C61A0", "#0F2E57"],
  day: ["#3D8FDB", "#D8ECFB", "#FFFFFF", "#9CC3E6", "#3F7DB8", "#164675"],
  night: ["#081A30", "#2C5C93", "#EAF3FC", "#2A5180", "#173A63", "#081C33"],
};
const DRAW: Record<Scene, (t: string[]) => string> = {
  ship: ([, , l, f, m, n]) => `<path d="M0 372 120 336 230 360 330 330 420 366H0z" fill="${f}"/><rect y="364" width="800" height="236" fill="${m}"/><path d="M430 372h210l-60 60H480z" fill="${l}" opacity=".35"/>
<g><path d="M500 150v210" stroke="${n}" stroke-width="7"/><path d="M424 176q74-22 156 0q22 62-6 128q-70-20-146 0q-22-66-4-128z" fill="${l}"/><path d="M462 168q-14 66 2 134M538 168q14 66 0 132" stroke="${f}" stroke-width="3" fill="none"/><path d="M500 150l44 12-44 12z" fill="${n}"/><path d="M392 340q8 62 58 70h108q58-10 74-88q-24 26-58 26H440q-32 0-48-8z" fill="${n}"/><path d="M430 372l-34 74M476 380l-24 78M526 380l-6 80M574 372l22 74" stroke="${n}" stroke-width="4"/></g>
<path d="M0 446q100-18 200 0t200 0 200 0 200 0v154H0z" fill="${n}" opacity=".55"/><path d="M0 500q100-18 200 0t200 0 200 0 200 0v100H0z" fill="${n}" opacity=".8"/>`,
  road: ([, , l, f, m, n]) => `<path d="M0 330 150 220 260 300 400 190 560 300 690 230 800 310V600H0z" fill="${f}"/><path d="M0 380Q200 300 420 350T800 340V600H0z" fill="${m}"/><path d="M0 470Q260 380 520 420T800 400V600H0z" fill="${n}"/>
<path d="M330 600Q360 500 520 462T560 392Q520 366 470 352Q520 372 520 392Q500 430 400 462T130 600z" fill="${l}" opacity=".92"/><g fill="${n}"><circle cx="556" cy="330" r="9"/><path d="M550 340l14 2 4 24-6 2 10 26-6 2-14-24-10 22-6-3 10-26-2-14-10 8-4-4z"/></g>`,
  lake: ([, , l, f, m, n]) => `<path d="M0 330 170 170 270 260 430 120 610 290 700 230 800 320V380H0z" fill="${f}"/><path d="M430 120l-52 46 34-6 18 20 24-22 36 20z" fill="${l}"/><path d="M0 350q200-40 400-10t400-10v50H0z" fill="${m}"/><rect y="372" width="800" height="228" fill="${m}"/><path d="M0 372h800v60q-400 30-800 0z" fill="${f}" opacity=".6"/>
<g fill="${n}"><path d="M600 372l22-70h-10l22-54h-8l24-62 24 62h-8l22 54h-10l22 70z"/><path d="M690 380l20-60h-9l19-48h-7l20-52 20 52h-7l19 48h-9l20 60z"/><path d="M530 376l14-42h-6l14-36 14 36h-6l14 42z"/></g><path d="M330 424q80 26 172 0q-10 30-40 32H370q-30-2-40-32z" fill="${n}"/><path d="M398 424q0-26 14-26t14 26zM444 424q0-20 11-20t11 20z" fill="${n}"/><path d="M0 520q200-30 420 0t380 0v80H0z" fill="${n}"/>`,
  lighthouse: ([, , l, f, m, n]) => `<path d="M530 176L0 60V250z" fill="${l}" opacity=".45"/><path d="M530 176L800 120V240z" fill="${l}" opacity=".3"/><path d="M0 390 160 350 300 384z" fill="${f}"/><rect y="384" width="800" height="216" fill="${m}"/><path d="M506 210h48l20 190h-88z" fill="${l}"/><path d="M501 254h58l5 46h-68zM492 346h76l5 46h-86z" fill="${m}"/><path d="M494 198h72v14h-72zM508 152h44v46h-44z" fill="${n}"/><path d="M516 160h28v32h-28z" fill="#F2C744"/><path d="M500 152l30-28 30 28z" fill="${n}"/><path d="M380 410q70-34 150-20t270-10v220H420z" fill="${n}"/><path d="M0 460q100-18 200 0t240 0v140H0z" fill="${n}" opacity=".6"/>`,
  book: ([a, , l, f, m, n]) => `<rect width="800" height="600" fill="${m}"/><rect x="330" y="0" width="400" height="352" fill="${n}"/><rect x="344" y="0" width="372" height="338" fill="url(#s)"/><circle cx="560" cy="210" r="44" fill="${l}"/><path d="M344 270q100-50 190-20t182-10v98H344z" fill="${f}"/><path d="M524 0h12v338h-12zM344 150h372v10H344z" fill="${n}"/><rect y="400" width="800" height="200" fill="${n}"/><path d="M0 400h800v10H0z" fill="${a}"/>
<path d="M500 404q-74-34-164-14l-26 40q100-18 190 12q92-30 192-12l-26-40q-92-20-166 14z" fill="${l}"/><path d="M500 404v38" stroke="${f}" stroke-width="4"/><path d="M356 402q64-10 122 14M350 414q64-10 126 14M646 402q-64-10-122 14M652 414q-64-10-126 14" stroke="${f}" stroke-width="3" fill="none"/><path d="M690 342h56v44q0 18-18 18h-20q-18 0-18-18zM746 352q24 0 24 18t-24 18" fill="${f}" stroke="${f}" stroke-width="5" fill-rule="evenodd"/>`,
  home: ([, , , f, m, n]) => `<path d="M0 340 180 260 340 330 520 240 800 340V600H0z" fill="${f}"/><path d="M0 410Q300 350 800 400V600H0z" fill="${m}"/><path d="M380 262l130-86 130 86v158H380z" fill="${n}"/><path d="M356 274l154-104 154 104-12 16-142-94-142 94z" fill="${n}"/><path d="M586 178h30v54h-30z" fill="${n}"/><g fill="#F9DE84"><path d="M414 296h56v52h-56zM550 296h56v52h-56z"/><path d="M490 326h42v94h-42z"/></g><path d="M440 296v52M414 322h56M578 296v52M550 322h56" stroke="${n}" stroke-width="5"/><path d="M490 420h42l70 180H410z" fill="#F9DE84" opacity=".35"/><path d="M676 420v-60" stroke="${n}" stroke-width="10"/><circle cx="676" cy="326" r="50" fill="${n}"/><path d="M0 470Q260 410 420 424L380 600H0zM800 460Q700 416 560 424l60 176H800z" fill="${n}" opacity=".65"/>`,
  peak: ([, , l, f, m, n]) => `<path d="M0 360 140 250 250 330 360 260 800 420V600H0z" fill="${f}"/><path d="M210 480 520 110 800 440V600H210z" fill="${m}"/><path d="M520 110l-86 103 38-10 26 34 32-40 30 32 38-26z" fill="${l}"/><path d="M520 110v-46l34 12-34 12" fill="#F2C744" stroke="${n}" stroke-width="4"/><path d="M0 500Q220 420 430 470T800 450V600H0z" fill="${n}"/><path d="M520 118q-40 60 10 110t-20 110-30 120" stroke="${l}" stroke-width="5" stroke-dasharray="3 14" stroke-linecap="round" fill="none"/>`,
  dock: ([, , l, f, m, n]) => `<path d="M0 340 200 290 420 330 620 280 800 330V360H0z" fill="${f}"/><rect y="350" width="800" height="250" fill="${m}"/><path d="M536 360h56l30 130H506z" fill="${l}" opacity=".4"/><path d="M300 430h320l20 22H280zM320 452v90M400 452v80M500 452v80M590 452v90" fill="${n}" stroke="${n}" stroke-width="12"/><g fill="${n}"><circle cx="440" cy="330" r="18"/><path d="M414 432q-6-78 26-78t28 78z"/><circle cx="492" cy="338" r="17"/><path d="M466 432q-4-70 26-70t30 70z"/></g>`,
  oak: ([, , l, f, m, n]) => `<path d="M0 380Q200 300 420 350T800 330V600H0z" fill="${f}"/><path d="M0 440Q300 380 800 430V600H0z" fill="${m}"/><path d="M486 430q16-70-6-150h50q-18 80 14 150z" fill="${n}"/><path d="M500 320l-60-50M516 310l66-54" stroke="${n}" stroke-width="14"/><g fill="${n}"><circle cx="420" cy="230" r="66"/><circle cx="500" cy="176" r="84"/><circle cx="592" cy="226" r="70"/><circle cx="510" cy="250" r="74"/></g><g fill="${l}" opacity=".3"><circle cx="530" cy="140" r="34"/><circle cx="604" cy="200" r="26"/><circle cx="440" cy="196" r="22"/></g><path d="M650 440v-34M640 418h20" stroke="${n}" stroke-width="6"/><circle cx="650" cy="398" r="12" fill="${n}"/><path d="M0 500Q400 440 800 490V600H0z" fill="${n}" opacity=".75"/>`,
  field: ([, , l, f, m, n]) => `<path d="M0 340 220 290 460 330 800 280V600H0z" fill="${f}"/><path d="M0 370Q400 330 800 360V600H0z" fill="${m}"/>${[-420, -260, -130, -40, 40, 130, 260, 420].map((d) => `<path d="M${540 + d * 0.12} 352L${540 + d * 2.2} 600" stroke="${l}" stroke-width="${6 + Math.abs(d) / 40}" opacity=".5"/>`).join("")}<g fill="none" stroke="${n}" stroke-width="6" stroke-linecap="round">${[610, 660, 710, 560].map((x, i) => `<path d="M${x} 600q-6-130 ${10 + i * 4}-${230 + i * 18}"/>`).join("")}</g><g fill="${n}">${[610, 660, 710, 560].map((x, i) => [0, 1, 2, 3].map((k) => `<ellipse cx="${x + 6 + i * 4 + (k % 2 ? 9 : -9)}" cy="${376 - i * 18 + k * 17}" rx="7" ry="14"/>`).join("")).join("")}</g>`,
  stars: ([, , l, f, m, n]) => `${[[90, 80], [260, 60], [420, 110], [620, 70], [700, 190], [740, 100], [600, 230], [470, 40]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 2.6 : 4}" fill="${l}"/>`).join("")}<path d="M530 110l9 41 41 9-41 9-9 41-9-41-41-9 41-9z" fill="#F2C744"/><path d="M0 390 200 350 380 388 560 340 800 390z" fill="${f}"/><rect y="384" width="800" height="216" fill="${m}"/><path d="M500 392h60l34 110H466z" fill="${l}" opacity=".28"/><path d="M518 330v70" stroke="${n}" stroke-width="4"/><path d="M522 330l40 58h-40zM514 340l-28 48h28z" fill="${l}"/><path d="M476 396h96q-8 22-26 22h-44q-18 0-26-22z" fill="${n}"/><path d="M0 480q100-16 200 0t200 0 200 0 200 0v120H0z" fill="${n}" opacity=".6"/>`,
};
const SUN: Record<Scene, [number, number, number]> = { ship: [610, 250, 46], road: [470, 180, 48], lake: [250, 130, 40], lighthouse: [700, 90, 0], book: [0, 0, 0], home: [230, 130, 32], peak: [250, 170, 42], dock: [564, 230, 50], oak: [270, 220, 46], field: [540, 250, 54], stars: [0, 0, 0] };

export function picture({ scene, mood }: Pic) {
  const t = TONE[mood];
  const [x, y, r] = SUN[scene];
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t[0]}"/><stop offset=".66" stop-color="${t[1]}"/></linearGradient><radialGradient id="o"><stop offset="0" stop-color="${t[2]}" stop-opacity=".75"/><stop offset="1" stop-color="${t[2]}" stop-opacity="0"/></radialGradient></defs><rect width="800" height="600" fill="url(#s)"/>${r ? `<circle cx="${x}" cy="${y}" r="${r * 4}" fill="url(#o)"/><circle cx="${x}" cy="${y}" r="${r}" fill="${t[2]}"/>` : ""}${DRAW[scene](t)}</svg>`);
}

/** Reads the words on the card and picks what to draw. */
export function sceneFor(words: string): Scene {
  const w = words.toLowerCase();
  const map: [RegExp, Scene][] = [[/acts|paul|ship|voyage/, "ship"], [/run|10k|race|mile/, "road"], [/trip|june|summer|lake|camp/, "lake"], [/helm|planner|phone app|build/, "lighthouse"], [/scripture|bible|read|book|table/, "book"], [/worship|dinner|home|house|family/, "home"], [/hard|train|lift|strong|climb|mountain/, "peak"], [/date|wife|marriage|two/, "dock"], [/outlast|teach|legacy|tree|oak/, "oak"], [/debt|give|generous|money|field|save/, "field"]];
  return map.find(([re]) => re.test(w))?.[1] ?? "stars";
}

// Ryan picked the gradient per area. ?look=blue and ?look=picture still show the other two.
const read = (): Look => {
  const v = new URLSearchParams(location.search).get("look");
  return v === "blue" || v === "picture" ? v : "area";
};
export function useLook() {
  return useSyncExternalStore(() => () => {}, read, () => "area" as Look);
}

export function backdrop(look: Look, area: AreaKey, seed: number, scene?: Pic) {
  return look === "picture" && scene ? picture(scene) : wash(area, seed, look === "blue");
}

/** What sits behind the words. `own` is a picture chosen for this card, and beats the look being tested. */
export function Art({ area, seed = 0, pic, own, from = "bottom" }: { area: AreaKey; seed?: number; pic?: Pic; own?: Pic | null; from?: "bottom" | "left" }) {
  const look = useLook();
  const shown = own ?? (look === "picture" ? pic : undefined);
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={shown ? picture(shown) : wash(area, seed, look === "blue")} alt="" draggable={false} className="pointer-events-none absolute inset-0 -z-20 size-full object-cover object-[50%_32%]" />
      {!shown && <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: "linear-gradient(90deg, rgba(8,28,51,.66), rgba(8,28,51,.44) 58%, transparent 92%)" }} />}
      {shown && <span aria-hidden="true" className={`absolute inset-0 -z-10 ${from === "left" ? "xl:hidden" : ""}`} style={{ background: from === "left"
        ? "linear-gradient(to top, rgba(9,34,68,.96) 8%, rgba(11,44,90,.8) 56%, rgba(13,52,104,.62) 74%, rgba(13,52,104,.42) 100%)"
        : "linear-gradient(to top, rgba(9,34,68,.96) 8%, rgba(11,44,90,.74) 40%, rgba(16,70,140,0) 74%)" }} />}
      {shown && from === "left" && <span aria-hidden="true" className="absolute inset-0 -z-10 hidden xl:block" style={{ background: "linear-gradient(90deg, rgba(9,34,68,.93) 0%, rgba(11,44,90,.72) 44%, rgba(16,70,140,0) 86%), linear-gradient(to top, rgba(9,34,68,.86), rgba(9,34,68,.5) 24%, rgba(9,34,68,0) 52%)" }} />}
    </>
  );
}
