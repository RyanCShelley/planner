// Prototype only (mockups): made-up sample content.
import type { Pic } from "./art";

export type AreaKey = "faith" | "fortitude" | "family" | "field" | "general";
// ink = the area's color, dark enough to read as a line icon on white
export const AREA: Record<AreaKey, { name: string; icon: string; color: string; ink: string }> = {
  faith: { name: "Faith", icon: "cross", color: "#FFFFFF", ink: "#1765C0" },
  fortitude: { name: "Fortitude", icon: "mountain", color: "#CFE4F8", ink: "#34526E" },
  family: { name: "Family", icon: "people", color: "#9CCFFF", ink: "#2F7DD1" },
  field: { name: "Field & Function", icon: "briefcase", color: "#C5D1DC", ink: "#102337" },
  general: { name: "General", icon: "house", color: "#C5D1DC", ink: "#5B7185" },
};
export const CORE4: AreaKey[] = ["faith", "fortitude", "family", "field"];

const svg = (w: number, h: number, body: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Inter,Arial,sans-serif">${body}</svg>`)}`;
/** Drawn stand-ins for a photo and a screenshot. */
export const SHOWER = svg(600, 800, `<rect width="600" height="800" fill="#B9C6D2"/>${Array.from({ length: 24 }, (_, i) => `<rect x="${(i % 4) * 152 - 4}" y="${Math.floor(i / 4) * 136}" width="146" height="130" fill="#D7E0E8"/>`).join("")}<circle cx="300" cy="420" r="120" fill="#8395A6"/><circle cx="300" cy="420" r="104" fill="#AEBCC9"/><rect x="284" y="300" width="32" height="140" rx="16" fill="#5B7185"/><path d="M300 540q-22 40 0 60q22-20 0-60z" fill="#2F7DD1"/><path d="M286 640q-16 30 0 44q16-14 0-44z" fill="#2F7DD1"/>`);
export const FILTER = svg(600, 800, `<rect width="600" height="800" fill="#fff"/><rect width="600" height="84" fill="#102337"/><text x="30" y="54" font-size="28" font-weight="700" fill="#fff">Hardware store</text><rect x="60" y="130" width="480" height="320" rx="14" fill="#E8F0FA"/><rect x="120" y="170" width="360" height="240" fill="#fff" stroke="#9FB2C4" stroke-width="12"/><path d="${Array.from({ length: 11 }, (_, i) => `M${144 + i * 30} 182v216`).join("")}" stroke="#C5D1DC" stroke-width="10"/><text x="40" y="520" font-size="34" font-weight="700" fill="#102337">Air filter, 16 x 25 x 1</text><text x="40" y="572" font-size="30" fill="#5B7185">Pack of 4</text><text x="40" y="640" font-size="44" font-weight="700" fill="#102337">$24.97</text><rect x="40" y="690" width="520" height="70" rx="35" fill="#1765C0"/><text x="222" y="735" font-size="28" font-weight="700" fill="#fff">Add to cart</text>`);

export type DayKey = "today" | "sat" | "sun" | "mon" | "tue" | "later" | "none";
export const DAYS: { key: DayKey; top: string; label: string; long: string }[] = [
  { key: "sat", top: "Sat", label: "26", long: "Tomorrow" },
  { key: "sun", top: "Sun", label: "27", long: "Sunday" },
  { key: "mon", top: "Mon", label: "28", long: "Monday" },
  { key: "tue", top: "Tue", label: "29", long: "Tuesday" },
  { key: "later", top: "Later", label: "", long: "Later" },
  { key: "none", top: "No date", label: "", long: "No date" },
];
export type Task = { id: string; title: string; area: AreaKey; day: DayKey; why?: string; repeats?: string; fresh?: boolean; done?: boolean; atts?: Att[] };
/** A photo, a screenshot or a link that goes with a task. */
export type Att = { id: string; kind: "image" | "link"; url: string; name: string };
export const TASKS: Task[] = [
  { id: "t1", title: "Order allergy refills", area: "family", day: "today", why: "Four days left in the box" },
  { id: "t2", title: "Wrap the last presents", area: "family", day: "today" },
  { id: "t3", title: "Call the plumber about the shower", area: "general", day: "today", why: "Closed today, leave a message", atts: [{ id: "at1", kind: "image", url: SHOWER, name: "Shower valve" }] },
  { id: "a0", title: "Thank the Christmas Eve volunteers", area: "faith", day: "sat" },
  { id: "b1", title: "Set out clothes for church", area: "faith", day: "sun", repeats: "Every Sunday" },
  { id: "a1", title: "Get a haircut", area: "fortitude", day: "sat" },
  { id: "d1", title: "Book the dentist", area: "fortitude", day: "tue" },
  { id: "a3", title: "Pick up flowers for Grandma", area: "family", day: "sat" },
  { id: "b2", title: "Plan dinners for the week", area: "family", day: "sun", repeats: "Every Sunday" },
  { id: "n2", title: "Find a chess set", area: "family", day: "none" },
  { id: "c1", title: "Send in the December mileage", area: "field", day: "mon" },
  { id: "n1", title: "Look into a standing desk", area: "field", day: "none", atts: [{ id: "at2", kind: "link", url: "https://www.wirecutter.com/reviews/best-standing-desk", name: "wirecutter.com" }] },
  { id: "c2", title: "Change the furnace filter", area: "general", day: "mon", repeats: "Every 3 months" },
  { id: "e1", title: "Renew the truck registration", area: "general", day: "later" },
  { id: "n3", title: "Fix the garage door sensor", area: "general", day: "none" },
  { id: "z1", title: "Mail the Christmas cards", area: "family", day: "none", done: true },
  { id: "z2", title: "Pay the water bill", area: "general", day: "none", done: true },
];

export type Action = { id: string; text: string; done: boolean };
export type Week = { label: string; done: string[]; missed: string[]; learned: string };
export type Project = { id: string; area: AreaKey; pic: Pic; name: string; goal: string; why: string; by: string; week: number; weeks: number; actions: Action[]; past: Week[] };
export const PROJECTS: Project[] = [
  { id: "p1", area: "faith", pic: { scene: "ship", mood: "dawn" }, name: "Spiritual growth", goal: "Read Acts by the end of January", why: "I want to know how the first church lived, so I can lead mine at home.", by: "January 31", week: 3, weeks: 8,
    actions: [{ id: "x1", text: "Read Acts 9–12", done: false }, { id: "x2", text: "Ask about the men's group", done: true }, { id: "x3", text: "Write one question for small group", done: false }],
    past: [
      { label: "Dec 14 – 20", done: ["Read Acts 5–8", "Pick a reading chair"], missed: [], learned: "Stephen's speech took two mornings. Slower is fine." },
      { label: "Dec 7 – 13", done: ["Read Acts 1–4"], missed: ["Find a study guide"], learned: "Mornings work. Evenings don't." },
    ] },
  { id: "p2", area: "fortitude", pic: { scene: "road", mood: "dawn" }, name: "Get stronger", goal: "Run a 10K by the end of March", why: "I want the energy to keep up with my family.", by: "March 31", week: 2, weeks: 15,
    actions: [{ id: "y1", text: "Run 2 miles, twice", done: true }, { id: "y2", text: "Buy running gloves", done: true }, { id: "y3", text: "Lift on Thursday", done: true }, { id: "y4", text: "Pick a race", done: false }],
    past: [{ label: "Dec 14 – 20", done: ["Run 1 mile, three times"], missed: [], learned: "Cold air is easier after ten minutes." }] },
  { id: "p3", area: "family", pic: { scene: "lake", mood: "day" }, name: "Time together", goal: "Plan a June trip we all want", why: "These summers with everyone home are short.", by: "February 28", week: 1, weeks: 10,
    actions: [{ id: "z1", text: "Ask everyone for dates", done: false }, { id: "z2", text: "Compare two places", done: false }], past: [] },
  { id: "p4", area: "field", pic: { scene: "lighthouse", mood: "night" }, name: "My planner", goal: "Have helm. on my iPhone by February", why: "The plan only works if it's in my pocket.", by: "February 1", week: 1, weeks: 6,
    actions: [{ id: "w1", text: "Approve the new designs", done: false }, { id: "w2", text: "Set up the Apple developer account", done: false }], past: [] },
];

// --- The cards: his words over a photo. One set, used on Today, in the morning ritual and in Life plan ---
export type Lettering = "thin" | "bold" | "book" | "clean";
export const PHOTOS = ["lion", "helmet", "mist", "lighthouse", "bible", "oak", "eagle", "alone", "city", "storm", "knights", "wolf", "night-sea", "climb"];
export type CardData = { id: string; deck: string; chapter: string; words: string; by?: string; body?: string; type: Lettering; photo: string | null; shade: number; today: boolean; loved?: boolean };
export const CHAPTERS = ["Purpose", "Faith", "Fortitude", "Family", "Field & Function", "Finances"];
export const CARDS: CardData[] = [
  { id: "l1", deck: "life", chapter: "Purpose", words: "Bring glory to God by accomplishing the work He has called me to do.", type: "book", photo: "mist", shade: 0.1, today: true, loved: true },
  { id: "l0", deck: "life", chapter: "Faith", words: "And without faith, it is impossible to please God.", by: "Hebrews 11:6", type: "bold", photo: "lion", shade: 0.15, today: true },
  { id: "l2", deck: "life", chapter: "Faith", words: "Scripture before screens", body: "I open my Bible before I open my phone. Ten minutes counts.", type: "thin", photo: "bible", shade: 0, today: true },
  { id: "l3", deck: "life", chapter: "Faith", words: "I lead worship at home", body: "Ten minutes after dinner. We read, one person prays, and everyone gets a turn choosing the song.", type: "book", photo: "city", shade: 0.25, today: false },
  { id: "l5", deck: "life", chapter: "Fortitude", words: "I do the hard thing first", type: "bold", photo: "helmet", shade: 0.15, today: true },
  { id: "l4", deck: "life", chapter: "Fortitude", words: "I train four days a week", body: "When a week goes badly, I walk for twenty minutes and start again Monday.", type: "clean", photo: "climb", shade: 0, today: false },
  { id: "l6", deck: "life", chapter: "Family", words: "Home and present by dinner", body: "The phone stays in the drawer until the kids are in bed.", type: "book", photo: "lighthouse", shade: 0.05, today: true },
  { id: "l7", deck: "life", chapter: "Family", words: "One date a month", body: "It's on the calendar before the month starts, and I plan it.", type: "thin", photo: "night-sea", shade: 0, today: false },
  { id: "l8", deck: "life", chapter: "Field & Function", words: "I build things that outlast me", type: "thin", photo: "oak", shade: 0.1, today: true },
  { id: "l9", deck: "life", chapter: "Finances", words: "Debt-free, then generous", body: "I give first, save second and spend what's left.", type: "clean", photo: "eagle", shade: 0.15, today: false },
  { id: "r1", deck: "res", chapter: "", words: "I finish what I start", type: "bold", photo: "knights", shade: 0.2, today: false },
  { id: "r2", deck: "res", chapter: "", words: "I tell the truth, even when it costs me", type: "book", photo: "storm", shade: 0.15, today: false },
  { id: "r3", deck: "res", chapter: "", words: "My phone stays out of reach at dinner", type: "clean", photo: "city", shade: 0.3, today: false },
  { id: "r4", deck: "res", chapter: "", words: "I read before I scroll", type: "thin", photo: "bible", shade: 0.05, today: false },
  { id: "r5", deck: "res", chapter: "", words: "I say thank you out loud", type: "bold", photo: "oak", shade: 0.15, today: false },
  { id: "r6", deck: "res", chapter: "", words: "I rest on Sunday", type: "book", photo: "lighthouse", shade: 0.05, today: false },
  { id: "q1", deck: "quotes", chapter: "", words: "Iron sharpens iron", by: "Proverbs 27:17", type: "bold", photo: "helmet", shade: 0.15, today: false },
  { id: "q2", deck: "quotes", chapter: "", words: "Our heart is restless until it rests in You.", by: "Augustine", type: "book", photo: "night-sea", shade: 0.05, today: false },
  { id: "q3", deck: "quotes", chapter: "", words: "He is no fool who gives what he cannot keep to gain that which he cannot lose.", by: "Jim Elliot", type: "thin", photo: "climb", shade: 0.1, today: false },
  { id: "q4", deck: "quotes", chapter: "", words: "Be strong and courageous. Do not be afraid.", by: "Joshua 1:9", type: "bold", photo: "wolf", shade: 0.15, today: false },
  { id: "q5", deck: "quotes", chapter: "", words: "It is not the critic who counts.", by: "Theodore Roosevelt", type: "clean", photo: "eagle", shade: 0.15, today: false },
];
