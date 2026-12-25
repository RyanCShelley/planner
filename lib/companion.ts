/**
 * Pure domain metadata and channel helpers for Helm's two companions:
 * - Pilot: day-to-day execution, local knowledge through tricky waters, tasks & today.
 * - Navigator: strategy, Life Plan, overall outcomes, and long-horizon projects.
 */

export type CompanionRole = "pilot" | "navigator";

export type CompanionMeta = {
  id: CompanionRole;
  name: string;
  roleLabel: string;
  tagline: string;
  greeting: string;
  description: string;
  color: string;
  softBg: string;
  starters: string[];
};

export const COMPANIONS: Record<CompanionRole, CompanionMeta> = {
  pilot: {
    id: "pilot",
    name: "Pilot",
    roleLabel: "Day-to-day",
    tagline: "Local knowledge · steering today",
    greeting: "What waters are we navigating today?",
    description:
      "Pilot knows your live tasks, overdue items, and Teamwork queue—helping you clear the deck, sequence today, and stay in command.",
    color: "#1765C0",
    softBg: "#EAF3FC",
    starters: [
      "What are the 2 things that matter most right now?",
      "Help me clear my overdue tasks without burning out.",
      "Walk me through what needs to move to Teamwork.",
    ],
  },
  navigator: {
    id: "navigator",
    name: "Navigator",
    roleLabel: "Strategy",
    tagline: "Big picture · life outcomes & projects",
    greeting: "Let's zoom out—what direction are we charting?",
    description:
      "Navigator keeps sight of your Life Plan, Core 4 areas, and active Projects—helping you think clearly about trade-offs and long-term direction.",
    color: "#34526E",
    softBg: "#E9EFF5",
    starters: [
      "Are my current projects aligned with my top outcomes this quarter?",
      "Help me think through a big decision I'm weighing.",
      "Which life area needs deliberate attention over the next 30 days?",
    ],
  },
};

export type ChannelPreset = {
  title: string;
  companion: CompanionRole;
  hint: string;
};

export const CHANNEL_STARTERS: ChannelPreset[] = [
  { title: "Q1 Strategy", companion: "navigator", hint: "Direction, priorities & trade-offs" },
  { title: "Daily Execution", companion: "pilot", hint: "Tactical pacing & clearing blockers" },
  { title: "Leadership & Team", companion: "navigator", hint: "People, culture & coaching" },
  { title: "Family & Home", companion: "pilot", hint: "Rhythms, errands & weekends" },
];

export type ChannelLike = {
  id: string;
  title: string;
  summary?: string;
  companion?: CompanionRole;
  pinned?: boolean;
  updated_at: string;
};

export function companionOf(ch: Pick<ChannelLike, "companion">): CompanionRole {
  return ch.companion === "pilot" ? "pilot" : "navigator";
}

export function sortChannels<T extends ChannelLike>(channels: T[]): T[] {
  return [...channels].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return b.updated_at.localeCompare(a.updated_at);
  });
}

export function filterChannels<T extends ChannelLike>(
  channels: T[],
  roleFilter: "all" | CompanionRole,
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  return sortChannels(
    channels.filter((ch) => {
      if (roleFilter !== "all" && companionOf(ch) !== roleFilter) return false;
      if (!q) return true;
      return (
        ch.title.toLowerCase().includes(q) ||
        (ch.summary ?? "").toLowerCase().includes(q)
      );
    }),
  );
}
