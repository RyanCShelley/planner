// The icon choices for areas and roles: line icons grouped by topic with search keywords, plus emoji.
// A stored icon is one of these keys, or a single emoji. Emoji render as React text, never as HTML.
import type { LucideIcon } from "lucide-react";
import {
  Activity, Anchor, Apple, Armchair, Award, Baby, Bath, Bed, Bike, Bird, BookHeart, BookMarked, BookOpen,
  Brain, Building2, Bus, Cake, Calculator, Calendar, Camera, Car, Cat, ChartLine, ChefHat, Church, Clock, Code,
  Coins, Crown, Dog, Earth, Feather, Film, Fish, Flag, Flower2, Footprints, Gamepad2, Gavel, Gem, Gift, Glasses,
  GraduationCap, Guitar, Hammer, Hand, HandCoins, HandHeart, HandHelping, Handshake, HardHat, Headphones,
  HeartHandshake, HeartPulse, Hospital, Hourglass, Infinity as InfinityIcon, Key, Lamp, Landmark, Laptop, Library,
  Lightbulb, Mail, Map, Medal, Megaphone, MessageCircle, Mic, Monitor, Moon, MountainSnow, Newspaper, NotebookPen,
  Paintbrush, Palette, PartyPopper, PawPrint, Pencil, Phone, PiggyBank, Pill, Plane, Podcast, Presentation, Puzzle,
  Receipt, Ribbon, Rocket, Sailboat, Salad, Scale, School, Scroll, ShieldCheck, Ship, ShoppingCart, Shirt, Smile,
  Snowflake, Sparkles, Sprout, Star, Stethoscope, Store, Sunrise, Sword, Swords, Tent, Timer, Tractor, TreePine,
  TrendingUp, Trophy, Tv, Umbrella, UserPlus, UserRound, Users, Utensils, Video, Wallet, Waves, Wheat, Wine, Wrench, Zap,
} from "lucide-react";

export type IconChoice = { key: string; label: string; words: string };
export type IconGroup = { name: string; icons: IconChoice[] };

// Line icons drawn with lucide (same 24px grid and round strokes as the built-in set in icons.tsx).
export const LUCIDE: Record<string, LucideIcon> = {
  church: Church, "book-open": BookOpen, "book-heart": BookHeart, "book-marked": BookMarked, scroll: Scroll,
  "praying-hands": HandHeart, hand: Hand, feather: Feather, sunrise: Sunrise, crown: Crown, star: Star, sparkles: Sparkles,
  infinity: InfinityIcon, gem: Gem, "heart-handshake": HeartHandshake, baby: Baby, user: UserRound, family: Users,
  "user-plus": UserPlus, smile: Smile, cake: Cake, gift: Gift, party: PartyPopper, dog: Dog, cat: Cat, paw: PawPrint,
  "building": Building2, laptop: Laptop, monitor: Monitor, code: Code, presentation: Presentation, chart: ChartLine,
  trending: TrendingUp, megaphone: Megaphone, mail: Mail, phone: Phone, message: MessageCircle, handshake: Handshake,
  "hard-hat": HardHat, hammer: Hammer, wrench: Wrench, store: Store, rocket: Rocket, lightbulb: Lightbulb,
  calendar: Calendar, clock: Clock, timer: Timer, hourglass: Hourglass, "heart-pulse": HeartPulse, activity: Activity,
  bike: Bike, footprints: Footprints, waves: Waves, apple: Apple, salad: Salad, stethoscope: Stethoscope, pill: Pill,
  hospital: Hospital, brain: Brain, moon: Moon, bed: Bed, "graduation-cap": GraduationCap, school: School,
  library: Library, notebook: NotebookPen, pencil: Pencil, glasses: Glasses, "helping-hand": HandHelping,
  landmark: Landmark, flag: Flag, earth: Earth, mic: Mic, podcast: Podcast, newspaper: Newspaper, scale: Scale,
  gavel: Gavel, ribbon: Ribbon, wallet: Wallet, "piggy-bank": PiggyBank, coins: Coins, "hand-coins": HandCoins,
  receipt: Receipt, calculator: Calculator, cart: ShoppingCart, utensils: Utensils, "chef-hat": ChefHat, armchair: Armchair,
  lamp: Lamp, bath: Bath, shirt: Shirt, key: Key, car: Car, bus: Bus, plane: Plane, map: Map,
  "mountain-snow": MountainSnow, tent: Tent, tree: TreePine, sprout: Sprout, flower: Flower2, wheat: Wheat,
  tractor: Tractor, fish: Fish, bird: Bird, anchor: Anchor, ship: Ship, sailboat: Sailboat, snowflake: Snowflake,
  umbrella: Umbrella, guitar: Guitar, headphones: Headphones, camera: Camera, video: Video, film: Film, tv: Tv,
  palette: Palette, paintbrush: Paintbrush, gamepad: Gamepad2, puzzle: Puzzle, wine: Wine, trophy: Trophy,
  medal: Medal, award: Award, "shield-check": ShieldCheck, sword: Sword, swords: Swords, zap: Zap,
};

// [key, label, extra search words]. Keys without a LUCIDE entry are the built-in drawings in icons.tsx.
const G: [string, [string, string, string][]][] = [
  ["Faith", [
    ["cross", "Cross", "faith christ jesus church gospel"], ["church", "Church", "faith worship congregation sunday elder pastor"],
    ["book-open", "Bible", "scripture word bible study devotion read church sermon"], ["book-heart", "Devotional", "bible quiet time journal scripture"],
    ["praying-hands", "Prayer", "pray prayer intercession hands worship church"], ["flame", "Spirit", "holy spirit fire revival passion"],
    ["scroll", "Scroll", "scripture law history"], ["crown", "Crown", "king kingdom reign"],
    ["sunrise", "Sunrise", "morning dawn hope resurrection"], ["feather", "Feather", "write psalm journal light"],
    ["sparkles", "Sparkles", "grace glory joy"], ["star", "Star", "light guide favorite"], ["anchor", "Anchor", "hope steadfast helm"],
  ]],
  ["Family and people", [
    ["gem", "Gem", "ring husband wife marriage spouse wedding anniversary"], ["heart", "Heart", "love husband wife marriage spouse"],
    ["heart-handshake", "Care", "love serve care husband wife spouse"], ["infinity", "Covenant", "marriage forever covenant"],
    ["people", "People", "family friends group church small group community"], ["family", "Family", "family household kids children parents father mother dad mom"],
    ["user", "Person", "me self individual father dad husband man"], ["baby", "Baby", "father dad mother mom parent child kid newborn"],
    ["user-plus", "Mentor", "mentor disciple friend invite"], ["smile", "Joy", "fun kids friend happy father dad"],
    ["cake", "Birthday", "birthday celebrate party"], ["gift", "Gift", "gift give present generosity"],
    ["party", "Celebrate", "party celebrate date night"], ["dog", "Dog", "pet dog"], ["cat", "Cat", "pet cat"], ["paw", "Pets", "pet animal"],
  ]],
  ["Work", [
    ["briefcase", "Briefcase", "work job business career office"], ["building", "Office", "company office business agency"],
    ["laptop", "Laptop", "work computer remote"], ["monitor", "Desk", "computer screen"], ["code", "Code", "programming developer software"],
    ["presentation", "Present", "teach meeting pitch speak"], ["chart", "Growth", "analytics data metrics sales marketing"],
    ["trending", "Trending", "growth sales revenue"], ["megaphone", "Marketing", "marketing ads announce brand"],
    ["mail", "Email", "inbox mail write"], ["phone", "Calls", "call phone sales"], ["message", "Chat", "message talk"],
    ["handshake", "Partner", "client deal partner agreement"], ["hard-hat", "Build", "construction job site"],
    ["store", "Store", "shop business retail"], ["rocket", "Launch", "launch startup ship"], ["lightbulb", "Idea", "idea creative think"],
    ["target", "Target", "goal focus aim"], ["calendar", "Calendar", "schedule plan"], ["clock", "Clock", "time hours"],
    ["timer", "Timer", "focus sprint pomodoro"], ["hourglass", "Hourglass", "time patience deadline"],
  ]],
  ["Health and fitness", [
    ["dumbbell", "Weights", "gym lift strength fitness workout"], ["heart-pulse", "Heart rate", "cardio health fitness"],
    ["activity", "Activity", "health vitals exercise"], ["footprints", "Walk", "walk run steps hike"], ["bike", "Bike", "cycle ride exercise"],
    ["waves", "Swim", "swim water ocean pool"], ["mountain", "Mountain", "hike climb fortitude challenge"],
    ["apple", "Nutrition", "food diet eat healthy"], ["salad", "Diet", "food diet meal healthy"],
    ["stethoscope", "Doctor", "health medical checkup"], ["pill", "Medicine", "health meds supplements"],
    ["hospital", "Hospital", "health medical care"], ["brain", "Mind", "mental health think learn"], ["moon", "Sleep", "rest sleep night sabbath"],
    ["bed", "Rest", "sleep rest recover"], ["shield", "Shield", "protect discipline guard father husband"], ["shield-check", "Discipline", "integrity accountability guard"],
  ]],
  ["Learning and growth", [
    ["book", "Book", "read reading study"], ["graduation-cap", "Graduate", "school degree thesis study"],
    ["school", "School", "school teach class kids"], ["library", "Library", "study research read"],
    ["notebook", "Journal", "journal notes write"], ["pencil", "Write", "write draft"], ["glasses", "Study", "read research"],
    ["compass", "Compass", "direction purpose vision"], ["map", "Map", "plan journey vision"],
  ]],
  ["Community and service", [
    ["helping-hand", "Serve", "serve volunteer help ministry outreach church deacon"], ["hand", "Hand", "help volunteer wave"],
    ["landmark", "Civic", "government civic community city"], ["flag", "Flag", "country lead milestone"], ["earth", "World", "missions global world"],
    ["mic", "Speak", "speak preach podcast teach church sermon"], ["podcast", "Podcast", "podcast show audio"], ["newspaper", "News", "news write publish"],
    ["scale", "Justice", "justice law balance"], ["gavel", "Law", "law legal court"], ["ribbon", "Cause", "cause awareness charity"],
  ]],
  ["Money", [
    ["wallet", "Wallet", "money budget spend finance"], ["piggy-bank", "Savings", "save money budget"], ["coins", "Coins", "money finance"],
    ["hand-coins", "Giving", "tithe give generosity donate money"], ["receipt", "Bills", "bills expenses taxes"], ["calculator", "Budget", "budget taxes numbers"],
  ]],
  ["Home and life", [
    ["house", "House", "home household general family father"], ["tool", "Tools", "repair fix maintenance chores"], ["hammer", "Hammer", "build fix project"],
    ["wrench", "Wrench", "repair fix car"], ["cart", "Groceries", "shopping errands groceries"], ["utensils", "Meals", "eat dinner food"],
    ["chef-hat", "Cook", "cook kitchen meal prep"], ["coffee", "Coffee", "coffee morning break meet"], ["armchair", "Relax", "rest home"],
    ["lamp", "Lamp", "home light"], ["bath", "Bath", "clean self care"], ["shirt", "Laundry", "clothes laundry"], ["key", "Key", "home house"],
    ["car", "Car", "drive commute errands"], ["bus", "Commute", "travel transit"], ["plane", "Travel", "trip vacation flight"],
  ]],
  ["Outdoors", [
    ["sun", "Sun", "day summer outside"], ["mountain-snow", "Peak", "climb ski winter"], ["tent", "Camp", "camping outdoors"],
    ["tree", "Tree", "forest outdoors nature"], ["leaf", "Leaf", "nature growth garden"], ["sprout", "Sprout", "grow garden new"],
    ["flower", "Flower", "garden beauty"], ["wheat", "Harvest", "farm harvest"], ["tractor", "Farm", "farm land"],
    ["fish", "Fishing", "fish lake"], ["bird", "Bird", "birding nature"], ["ship", "Ship", "boat sea voyage helm"],
    ["sailboat", "Sail", "boat sea sailing"], ["snowflake", "Winter", "snow cold ski"], ["umbrella", "Umbrella", "rain beach"], ["egg", "Egg", "chickens farm new"],
  ]],
  ["Hobbies", [
    ["music", "Music", "song worship band church"], ["guitar", "Guitar", "music play"], ["headphones", "Listen", "music podcast audio"],
    ["camera", "Photo", "photography camera"], ["video", "Video", "film record youtube"], ["film", "Movie", "movie film date night"],
    ["tv", "TV", "show watch"], ["palette", "Art", "art paint create"], ["paintbrush", "Paint", "art paint"],
    ["gamepad", "Games", "game play kids"], ["puzzle", "Puzzle", "game problem solve"], ["wine", "Wine", "dinner date"],
    ["trophy", "Trophy", "win sports award achievement"], ["medal", "Medal", "win achievement"], ["award", "Award", "achievement honor"],
    ["sword", "Sword", "fight spiritual warfare"], ["swords", "Battle", "fight compete"], ["zap", "Energy", "power energy fast"],
  ]],
];

export const ICON_GROUPS: IconGroup[] = G.map(([name, rows]) => ({
  name,
  icons: rows.map(([key, label, words]) => ({ key, label, words: `${key} ${label} ${words}`.toLowerCase() })),
}));

// Emoji with search words. Any other emoji can be typed into the search box.
const E: [string, string][] = [
  ["✝️", "cross faith"], ["⛪", "church worship sunday"], ["🛐", "worship church pray"], ["🙏", "pray prayer hands"], ["📖", "bible book read"], ["🕊️", "dove peace spirit"],
  ["🔥", "fire spirit"], ["👑", "crown king"], ["✨", "sparkles"], ["⚓", "anchor hope"], ["🌅", "sunrise morning"],
  ["💍", "ring husband wife marriage"], ["❤️", "heart love"], ["💑", "couple husband wife marriage"], ["👨‍👩‍👧‍👦", "family"],
  ["👨‍👧", "father dad daughter"], ["👨‍👦", "father dad son"], ["👶", "baby child"], ["🧔", "father dad man husband beard"], ["👨", "man father husband dad"], ["👩", "woman wife mom mother"], ["👨‍👦‍👦", "father dad sons boys"], ["👨‍👧‍👧", "father dad daughters girls"], ["🧒", "kid child"], ["🤝", "partner handshake"],
  ["🎂", "birthday"], ["🎁", "gift"], ["🐶", "dog pet"], ["🐱", "cat pet"],
  ["💼", "work briefcase"], ["💻", "laptop work"], ["📈", "growth chart"], ["📣", "marketing"], ["📞", "phone call"],
  ["✉️", "email"], ["🚀", "launch"], ["💡", "idea"], ["🎯", "target goal"], ["🗓️", "calendar"], ["⏱️", "timer focus"],
  ["💪", "strength fitness"], ["🏋️", "weights gym"], ["🏃", "run"], ["🚴", "bike"], ["🏊", "swim"], ["🥗", "salad diet"],
  ["🍎", "apple nutrition"], ["😴", "sleep rest"], ["🧠", "mind"], ["🩺", "doctor health"], ["🛡️", "shield"],
  ["📚", "books study"], ["🎓", "graduate school thesis"], ["✏️", "write"], ["📝", "notes journal"], ["🧭", "compass direction"],
  ["🙌", "serve praise"], ["🌍", "world missions"], ["🎤", "speak preach"], ["⚖️", "justice"], ["🏛️", "civic"],
  ["💰", "money"], ["🐷", "savings"], ["🧾", "bills"], ["🏠", "home house"], ["🛠️", "tools repair"], ["🛒", "groceries"],
  ["🍳", "cook"], ["☕", "coffee"], ["🚗", "car"], ["✈️", "travel"], ["⛰️", "mountain"], ["🏕️", "camp"], ["🌲", "tree"],
  ["🌱", "grow"], ["🎣", "fishing"], ["⛵", "sail"], ["🎵", "music"], ["🎸", "guitar"], ["📷", "photo"], ["🎨", "art"],
  ["🎮", "games"], ["🏆", "trophy"], ["⚽", "soccer sports"], ["🏈", "football sports"], ["⚾", "baseball sports"],
];
export const EMOJI: IconChoice[] = E.map(([key, words]) => ({ key, label: key, words: words.toLowerCase() }));

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/** The first emoji in the text (one grapheme, with its skin tone or joiners), or null. */
export function emojiIn(text: string): string | null {
  const graphemes = segmenter ? [...segmenter.segment(text)].map((s) => s.segment) : [...text];
  return graphemes.find((g) => g.length <= 32 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g)) ?? null;
}

/** True when a stored icon is a single emoji rather than a key. */
export function isEmoji(icon: string): boolean {
  return emojiIn(icon) === icon;
}

/** Icons and emoji matching every word of the query. */
export function searchIcons(query: string): { icons: IconChoice[]; emoji: IconChoice[] } {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (c: IconChoice) => words.every((w) => c.words.split(" ").some((x) => x.startsWith(w)));
  const seen = new Set<string>();
  const icons = ICON_GROUPS.flatMap((g) => g.icons).filter((c) => !seen.has(c.key) && seen.add(c.key) && hit(c));
  return { icons, emoji: EMOJI.filter(hit) };
}
