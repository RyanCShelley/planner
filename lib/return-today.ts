// "The app always opens on Today": iOS brings an installed app back on whatever page it was left on. These are the
// rules for when coming back should go to Today instead (components/return-to-today.tsx watches for it).

export const AWAY_MS = 5 * 60_000;

export type Return = {
  /** Installed on the Home Screen or Dock, or the iPhone app. Ordinary browser tabs are left alone. */
  installed: boolean;
  path: string;
  /** When the app was last left, and the local date then. Null: it wasn't. */
  left: { at: number; day: string } | null;
  now: number;
  day: string;
  /** When a notification or widget last sent him somewhere. */
  linkedAt: number;
  /** Something typed, spoken or under way that isn't saved yet. */
  unfinished: boolean;
};

export function goesToToday(r: Return): boolean {
  if (!r.installed || !r.left || r.unfinished) return false;
  if (r.path === "/helm" || r.path.startsWith("/helm/")) return false;
  if (r.linkedAt >= r.left.at) return false;
  return r.day !== r.left.day || r.now - r.left.at >= AWAY_MS;
}

let linked = 0;
/** A notification or widget is opening its own page: coming back must not move him off it. */
export function noteLink(at = Date.now()) {
  linked = at;
}
export const lastLink = () => linked;
