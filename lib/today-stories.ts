import type { Area, AreaFocus, DeckCard, Goal, LifePlanDoc, Note, Notebook, Project } from "./types";

export type TodayStoryCategory = "focus" | "resolutions" | "bible" | "growth" | "projects";

export type TodayStorySlide = {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  footnote?: string;
  image: string;
  href?: string;
  hrefLabel?: string;
  askPrompt?: string;
};

export type TodayStoryDeck = {
  id: string;
  shortTitle: string;
  cardTitle: string;
  subtitle: string;
  category: TodayStoryCategory;
  ringColor: string;
  badgeBg: string;
  coverImage: string;
  slides: TodayStorySlide[];
};

export type FeedHighlight = {
  deckId: string;
  category: "bible" | "growth";
  heading: string;
  subheading: string;
  body: string;
  href: string;
  askPrompt: string;
};

export type ResolutionSection = {
  name: string;
  items: string[];
};

const STORY_IMAGES = ["galilee", "david", "paul", "philosopher", "captain", "lee", "ships"] as const;

const SECTION_THEMES: Record<string, { ring: string; badge: string; image: string }> = {
  faith: { ring: "from-[#E0A800] via-[#F2C744] to-[#1765C0]", badge: "bg-[#E0A800]", image: "galilee" },
  family: { ring: "from-[#D9683C] via-[#A8481F] to-[#1765C0]", badge: "bg-[#D9683C]", image: "david" },
  fortitude: { ring: "from-[#2474C6] via-[#1765C0] to-[#102337]", badge: "bg-[#2474C6]", image: "lee" },
  field: { ring: "from-[#34526E] via-[#1765C0] to-[#102337]", badge: "bg-[#34526E]", image: "captain" },
  financial: { ring: "from-[#2F5D86] via-[#34526E] to-[#1765C0]", badge: "bg-[#2F5D86]", image: "ships" },
};

const FALLBACK_RESOLUTION_THEMES = [
  { ring: "from-[#E0A800] via-[#F2C744] to-[#1765C0]", badge: "bg-[#E0A800]" },
  { ring: "from-[#D9683C] via-[#A8481F] to-[#1765C0]", badge: "bg-[#D9683C]" },
  { ring: "from-[#2474C6] via-[#1765C0] to-[#102337]", badge: "bg-[#2474C6]" },
  { ring: "from-[#34526E] via-[#1765C0] to-[#102337]", badge: "bg-[#34526E]" },
];

function decodeEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " "));
}

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "section";
}

function themeForSection(name: string, idx: number) {
  const lower = name.toLowerCase();
  if (lower.includes("faith") || lower.includes("spirit") || lower.includes("god")) return SECTION_THEMES.faith;
  if (lower.includes("family") || lower.includes("marriage") || lower.includes("home") || lower.includes("parent")) return SECTION_THEMES.family;
  if (lower.includes("fortitude") || lower.includes("health") || lower.includes("body") || lower.includes("fitness")) return SECTION_THEMES.fortitude;
  if (lower.includes("field") || lower.includes("function") || lower.includes("work") || lower.includes("career") || lower.includes("lead")) return SECTION_THEMES.field;
  if (lower.includes("financ") || lower.includes("money") || lower.includes("wealth") || lower.includes("steward")) return SECTION_THEMES.financial;
  const fallback = FALLBACK_RESOLUTION_THEMES[idx % FALLBACK_RESOLUTION_THEMES.length];
  return { ...fallback, image: STORY_IMAGES[idx % STORY_IMAGES.length] };
}

function shortDateLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function splitResolutionTitleAndBody(text: string): { title: string; body: string } {
  const clean = text.trim();
  const dashSplit = clean.match(/^([^—–:\n]{4,64})\s*[—–:]\s+(.+)$/);
  if (dashSplit) {
    return { title: dashSplit[1].trim(), body: dashSplit[2].trim() };
  }
  const sentenceSplit = clean.match(/^([^.!?]{6,80}[.!?])\s+(.+)$/);
  if (sentenceSplit) {
    return { title: sentenceSplit[1].trim(), body: sentenceSplit[2].trim() };
  }
  if (clean.length <= 76) {
    return { title: clean, body: "" };
  }
  return { title: `${clean.slice(0, 68).trimEnd()}…`, body: clean };
}

/**
 * Parse a rich-text or plain-text Resolutions document into named sections with individual resolution lines.
 * Supports <h1>-<h4> headings, standalone bold paragraphs (<p><strong>Section</strong></p>), and markdown/plain headings.
 */
export function parseResolutionSections(raw: string | null | undefined): ResolutionSection[] {
  if (!raw || !raw.trim()) return [];
  const sections: ResolutionSection[] = [];
  let current: ResolutionSection | null = null;

  const ensureSection = (name: string) => {
    const clean = name.replace(/:$/, "").trim();
    const existing = sections.find((s) => s.name.toLowerCase() === clean.toLowerCase());
    if (existing) {
      current = existing;
      return;
    }
    current = { name: clean, items: [] };
    sections.push(current);
  };

  const pushItem = (text: string) => {
    const clean = text.replace(/^[-•*]\s+/, "").replace(/^\d+[.)]\s+/, "").trim();
    if (!clean) return;
    if (!current) ensureSection("Resolutions");
    current!.items.push(clean);
  };

  const hasHtml = /<[a-z][\s\S]*>/i.test(raw);
  if (hasHtml) {
    // Tokenize block elements in document order: headings, list items, and paragraphs.
    const blockRe = /<(h[1-4]|li|p)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let match: RegExpExecArray | null;
    while ((match = blockRe.exec(raw)) !== null) {
      const tag = match[1].toLowerCase();
      const inner = match[2];
      const text = stripTags(inner);
      if (!text) continue;

      if (tag.startsWith("h")) {
        ensureSection(text);
        continue;
      }

      if (tag === "p") {
        // Standalone bold paragraph like <p><strong>Faith</strong></p> acts as a section heading.
        const strippedNoBold = decodeEntities(inner.replace(/<(strong|b)\b[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, " "));
        if (/<(strong|b)\b/i.test(inner) && !strippedNoBold && text.length <= 48) {
          ensureSection(text);
          continue;
        }
        // Short heading-like line ending in ":" (e.g. "Family:")
        if (text.endsWith(":") && text.length <= 42) {
          ensureSection(text);
          continue;
        }
      }

      pushItem(text);
    }
  } else {
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const mdHeading = trimmed.match(/^#{1,4}\s+(.+)$/);
      if (mdHeading) {
        ensureSection(mdHeading[1]);
        continue;
      }
      if (trimmed.endsWith(":") && trimmed.length <= 42 && !/^[-•*]/.test(trimmed)) {
        ensureSection(trimmed);
        continue;
      }
      pushItem(trimmed);
    }
  }

  return sections.filter((s) => s.items.length > 0);
}

function extractNoteSummary(note: Note): { title: string; body: string; dateLabel: string } | null {
  const dateLabel = shortDateLabel(note.entry_date ?? note.created_at);
  const answered = (note.fields ?? []).map((f) => ({ q: f.q.trim(), a: stripTags(f.a) })).filter((f) => f.a);

  if (answered.length > 0) {
    const first = answered[0];
    // Prefer application / takeaway / observation fields for the main body when available.
    const highlightField =
      answered.find((f) => /apply|stood out|key idea|takeaway|change|learn/i.test(f.q)) ??
      (answered.length > 1 ? answered[1] : null);
    const title = first.a.length <= 72 ? first.a : note.title?.trim() || `${first.a.slice(0, 66).trimEnd()}…`;
    const bodyParts = highlightField && highlightField !== first
      ? [highlightField.a]
      : answered.slice(1).map((f) => f.a);
    const body = bodyParts.join("\n\n") || (first.a.length > 72 ? first.a : "");
    return { title, body: body || first.a, dateLabel };
  }

  const plainBody = stripTags(note.body);
  const title = note.title?.trim();
  if (!plainBody && !title) return null;
  return {
    title: title || (plainBody.length <= 72 ? plainBody : `${plainBody.slice(0, 66).trimEnd()}…`),
    body: plainBody || title || "",
    dateLabel,
  };
}

export function buildTodayStories({
  day,
  focus,
  heroLine,
  artName,
  resolutionsDoc,
  deckCards,
  notebooks,
  notes,
  projects,
  areas,
  focuses,
  goals,
}: {
  day: string;
  focus: string;
  heroLine: string;
  artName: string;
  resolutionsDoc: LifePlanDoc | null | undefined;
  deckCards: DeckCard[];
  notebooks: Notebook[];
  notes: Note[];
  projects: Project[];
  areas: Area[];
  focuses: AreaFocus[];
  goals: Goal[];
}): { decks: TodayStoryDeck[]; highlight: FeedHighlight | null } {
  const decks: TodayStoryDeck[] = [];

  // 1. Today's Focus — always first; tapping opens the existing OpenStory swipe deck.
  decks.push({
    id: "today-focus",
    shortTitle: "Today",
    cardTitle: "Today's Focus",
    subtitle: "Daily brief",
    category: "focus",
    ringColor: "from-[#1765C0] via-[#34526E] to-[#F2C744]",
    badgeBg: "bg-[#1765C0]",
    coverImage: `/brand/today/${artName}.jpg`,
    slides: [
      {
        id: "focus-main",
        eyebrow: `TODAY'S FOCUS · ${shortDateLabel(day).toUpperCase()}`,
        title: focus || "Set your course for today.",
        body: heroLine || "Tap to review your focus, daily brief, and up-next tasks.",
        image: `/brand/today/${artName}.jpg`,
      },
    ],
  });

  // 2. Resolutions grouped by section (from Life Plan Resolutions doc, falling back to resolution DeckCards).
  const docSections = parseResolutionSections(resolutionsDoc?.body);
  let resolutionSections: ResolutionSection[] = docSections;

  if (resolutionSections.length === 0) {
    const resCards = deckCards.filter((c) => c.kind === "resolution").sort((a, b) => a.sort - b.sort);
    if (resCards.length > 0) {
      const grouped = new Map<string, string[]>();
      for (const c of resCards) {
        const key = c.title?.trim() || "Resolutions";
        const body = c.body.trim();
        if (!body) continue;
        grouped.set(key, [...(grouped.get(key) ?? []), body]);
      }
      resolutionSections = Array.from(grouped.entries()).map(([name, items]) => ({ name, items }));
    }
  }

  resolutionSections.forEach((sec, idx) => {
    const theme = themeForSection(sec.name, idx);
    const isGeneric = sec.name.toLowerCase() === "resolutions";
    const deckId = `resolutions-${slugify(sec.name)}`;
    decks.push({
      id: deckId,
      shortTitle: isGeneric ? "Resolutions" : sec.name,
      cardTitle: isGeneric ? "Resolutions" : `Resolutions · ${sec.name}`,
      subtitle: `${sec.items.length} ${sec.items.length === 1 ? "resolution" : "resolutions"}`,
      category: "resolutions",
      ringColor: theme.ring,
      badgeBg: theme.badge,
      coverImage: `/brand/today/${theme.image}.jpg`,
      slides: sec.items.map((line, i) => {
        const { title, body } = splitResolutionTitleAndBody(line);
        const imgName = i === 0 ? theme.image : STORY_IMAGES[(idx + i) % STORY_IMAGES.length];
        return {
          id: `${deckId}-${i}`,
          eyebrow: `${isGeneric ? "RESOLUTIONS" : `RESOLUTIONS · ${sec.name.toUpperCase()}`} (${i + 1} OF ${sec.items.length})`,
          title,
          body,
          footnote: "Life Plan · Resolutions",
          image: `/brand/today/${imgName}.jpg`,
          href: "/areas?tab=resolutions",
          hrefLabel: "Edit resolutions",
          askPrompt: `Help me live out this ${isGeneric ? "" : `${sec.name} `}resolution today: "${line}"`,
        };
      }),
    });
  });

  // 3. Bible Study highlights (from Devotional notebook).
  let highlight: FeedHighlight | null = null;
  const devotionalBook = notebooks.find((b) => b.key === "devotional");
  if (devotionalBook) {
    const devNotes = notes
      .filter((n) => n.notebook_id === devotionalBook.id)
      .sort((a, b) => (b.entry_date ?? b.created_at).localeCompare(a.entry_date ?? a.created_at))
      .map((n) => ({ note: n, summary: extractNoteSummary(n) }))
      .filter((x): x is { note: Note; summary: NonNullable<ReturnType<typeof extractNoteSummary>> } => x.summary !== null)
      .slice(0, 6);

    if (devNotes.length > 0) {
      decks.push({
        id: "bible-study",
        shortTitle: "Bible Study",
        cardTitle: "Bible Study",
        subtitle: `${devNotes.length} ${devNotes.length === 1 ? "highlight" : "highlights"}`,
        category: "bible",
        ringColor: "from-[#34526E] via-[#1765C0] to-[#D9683C]",
        badgeBg: "bg-[#2F5D86]",
        coverImage: "/brand/today/paul.jpg",
        slides: devNotes.map(({ note, summary }, i) => ({
          id: `bible-${note.id}`,
          eyebrow: `BIBLE STUDY${summary.dateLabel ? ` · ${summary.dateLabel.toUpperCase()}` : ""}`,
          title: summary.title,
          body: summary.body === summary.title ? "" : summary.body,
          footnote: "Daily Devotional",
          image: `/brand/today/${i === 0 ? "paul" : STORY_IMAGES[(i + 2) % STORY_IMAGES.length]}.jpg`,
          href: "/notebooks?write=devotional",
          hrefLabel: "Open Devotional",
          askPrompt: `Let's reflect on my devotional note (${summary.title}): ${summary.body}`,
        })),
      });

      const newest = devNotes[0];
      highlight = {
        deckId: "bible-study",
        category: "bible",
        heading: "Bible Study Highlight",
        subheading: [newest.summary.dateLabel, newest.summary.title].filter(Boolean).join(" · "),
        body: newest.summary.body,
        href: "/notebooks?write=devotional",
        askPrompt: `Help me apply this devotional takeaway today: ${newest.summary.title} — ${newest.summary.body}`,
      };
    }
  }

  // 4. Personal Development highlights (from Growth notebook).
  const growthBook = notebooks.find((b) => b.key === "growth");
  if (growthBook) {
    const growthNotes = notes
      .filter((n) => n.notebook_id === growthBook.id)
      .sort((a, b) => (b.entry_date ?? b.created_at).localeCompare(a.entry_date ?? a.created_at))
      .map((n) => ({ note: n, summary: extractNoteSummary(n) }))
      .filter((x): x is { note: Note; summary: NonNullable<ReturnType<typeof extractNoteSummary>> } => x.summary !== null)
      .slice(0, 6);

    if (growthNotes.length > 0) {
      decks.push({
        id: "personal-dev",
        shortTitle: "Personal Dev",
        cardTitle: "Personal Dev",
        subtitle: `${growthNotes.length} ${growthNotes.length === 1 ? "takeaway" : "takeaways"}`,
        category: "growth",
        ringColor: "from-[#1765C0] to-[#D9683C]",
        badgeBg: "bg-[#A8481F]",
        coverImage: "/brand/today/philosopher.jpg",
        slides: growthNotes.map(({ note, summary }, i) => ({
          id: `growth-${note.id}`,
          eyebrow: `PERSONAL DEVELOPMENT${summary.dateLabel ? ` · ${summary.dateLabel.toUpperCase()}` : ""}`,
          title: summary.title,
          body: summary.body === summary.title ? "" : summary.body,
          footnote: "Personal Development Journal",
          image: `/brand/today/${i === 0 ? "philosopher" : STORY_IMAGES[(i + 3) % STORY_IMAGES.length]}.jpg`,
          href: "/notebooks?write=growth",
          hrefLabel: "Open Journal",
          askPrompt: `How can I put this personal development idea into action today: ${summary.title} — ${summary.body}`,
        })),
      });

      if (!highlight) {
        const newest = growthNotes[0];
        highlight = {
          deckId: "personal-dev",
          category: "growth",
          heading: "Personal Development",
          subheading: [newest.summary.dateLabel, newest.summary.title].filter(Boolean).join(" · "),
          body: newest.summary.body,
          href: "/notebooks?write=growth",
          askPrompt: `How can I put this takeaway into action today: ${newest.summary.title} — ${newest.summary.body}`,
        };
      }
    }
  }

  // 5. Focused Projects (active projects with area, purpose/goal/current chunk).
  const activeProjects = projects
    .filter((p) => p.status === "active")
    .sort((a, b) => (a.finish_date ?? "9999").localeCompare(b.finish_date ?? "9999") || a.created_at.localeCompare(b.created_at))
    .slice(0, 8);

  if (activeProjects.length > 0) {
    const areaMap = new Map(areas.map((a) => [a.id, a.name]));
    decks.push({
      id: "project-focus",
      shortTitle: "Projects",
      cardTitle: "Project Focus",
      subtitle: `${activeProjects.length} active`,
      category: "projects",
      ringColor: "from-[#34526E] to-[#1765C0]",
      badgeBg: "bg-[#34526E]",
      coverImage: "/brand/today/captain.jpg",
      slides: activeProjects.map((project, i) => {
        const areaName = areaMap.get(project.area_id) ?? "Project";
        const goal = goals.find((g) => g.project_id === project.id);
        const areaFocus = focuses.find((f) => f.area_id === project.area_id && !f.ended_on);
        const nextChunk = project.chunk_order?.[0];
        const body =
          project.purpose?.trim() ||
          goal?.goal?.trim() ||
          (nextChunk ? `Next focus: ${nextChunk.name}${nextChunk.why ? ` — ${nextChunk.why}` : ""}` : "") ||
          (areaFocus?.body ? stripTags(areaFocus.body).slice(0, 180) : "") ||
          "Open this project to review milestones and next actions.";
        const target = project.finish_date ? `Target: ${shortDateLabel(project.finish_date)}` : "Active project";
        return {
          id: `proj-${project.id}`,
          eyebrow: `PROJECT FOCUS · ${areaName.toUpperCase()}`,
          title: project.title,
          body,
          footnote: target,
          image: `/brand/today/${i === 0 ? "captain" : STORY_IMAGES[(i + 4) % STORY_IMAGES.length]}.jpg`,
          href: `/projects/${project.id}`,
          hrefLabel: "Open project",
          askPrompt: `What's the single best next step I can take on "${project.title}" today?`,
        };
      }),
    });
  }

  return { decks, highlight };
}
