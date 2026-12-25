import test from "node:test";
import assert from "node:assert/strict";
import { buildTodayStories, parseResolutionSections } from "./today-stories.ts";
import type { Area, AreaFocus, DeckCard, Goal, LifePlanDoc, Note, Notebook, Project } from "./types.ts";

test("parseResolutionSections splits HTML headings and bold section headers cleanly", () => {
  const html = `
    <h2>Faith</h2>
    <ul>
      <li>Begin every morning in Scripture before email.</li>
      <li>Lead family worship three nights a week.</li>
    </ul>
    <p><strong>Family</strong></p>
    <ul>
      <li>Phone on the counter at 5:30 PM.</li>
    </ul>
    <h3>Fortitude</h3>
    <p>Move my body 4 times a week.</p>
  `;
  const sections = parseResolutionSections(html);
  assert.deepEqual(sections, [
    {
      name: "Faith",
      items: ["Begin every morning in Scripture before email.", "Lead family worship three nights a week."],
    },
    {
      name: "Family",
      items: ["Phone on the counter at 5:30 PM."],
    },
    {
      name: "Fortitude",
      items: ["Move my body 4 times a week."],
    },
  ]);
});

test("parseResolutionSections handles plain text headings and bullets", () => {
  const text = `
Faith:
- Pray before opening Slack
- Read Psalms daily

Work:
1. Finish what I start before adding new projects
  `;
  const sections = parseResolutionSections(text);
  assert.deepEqual(sections, [
    { name: "Faith", items: ["Pray before opening Slack", "Read Psalms daily"] },
    { name: "Work", items: ["Finish what I start before adding new projects"] },
  ]);
});

test("buildTodayStories assembles Focus, Resolution sections, Bible Study, Personal Dev, and Projects", () => {
  const resolutionsDoc: LifePlanDoc = {
    id: "doc-1",
    slug: "resolutions",
    title: "Resolutions",
    body: "<h2>Faith</h2><ul><li>First fruits of the morning — Open Scripture first.</li></ul><h2>Family</h2><ul><li>Devices away at 5:30 PM.</li></ul>",
    updated_at: "2026-12-20T00:00:00Z",
  };
  const notebooks: Notebook[] = [
    { id: "nb-dev", key: "devotional", name: "Devotional", icon: "book", prompts: [], ai_read: true, find_commitments: false, ink: false, sort: 0, created_at: "", updated_at: "" },
    { id: "nb-gro", key: "growth", name: "Personal Development", icon: "flame", prompts: [], ai_read: true, find_commitments: false, ink: false, sort: 1, created_at: "", updated_at: "" },
  ];
  const notes: Note[] = [
    {
      id: "n-1",
      notebook_id: "nb-dev",
      title: "Dec 24",
      body: "",
      entry_date: "2026-12-24",
      fields: [
        { q: "What did I just read?", a: "Psalm 46:10" },
        { q: "How does this apply to me?", a: "Pause and trust instead of forcing outcomes." },
      ],
      created_at: "2026-12-24T07:00:00Z",
      updated_at: "2026-12-24T07:05:00Z",
    },
    {
      id: "n-2",
      notebook_id: "nb-gro",
      title: "Essentialism",
      body: "<p>Clarity precedes speed.</p>",
      entry_date: "2026-12-23",
      created_at: "2026-12-23T08:00:00Z",
      updated_at: "2026-12-23T08:00:00Z",
    },
  ];
  const areas: Area[] = [{ id: "a-1", name: "Field & Function", icon: "briefcase", color: "teal", sort: 0, context: null }];
  const projects: Project[] = [
    { id: "p-1", area_id: "a-1", title: "Helm Companion", purpose: "Keep life outcomes front and center.", start_date: null, finish_date: "2026-12-31", created_at: "2026-12-01T00:00:00Z", status: "active" },
    { id: "p-2", area_id: "a-1", title: "Paused Item", purpose: "Not shown", start_date: null, finish_date: null, created_at: "2026-12-01T00:00:00Z", status: "paused" },
  ];
  const focuses: AreaFocus[] = [];
  const goals: Goal[] = [];
  const deckCards: DeckCard[] = [];

  const { decks, highlight } = buildTodayStories({
    day: "2026-12-24",
    focus: "Be present with family.",
    heroLine: "3 tasks · 1 event",
    artName: "ships",
    resolutionsDoc,
    deckCards,
    notebooks,
    notes,
    projects,
    areas,
    focuses,
    goals,
  });

  assert.deepEqual(
    decks.map((d) => d.id),
    ["today-focus", "resolutions-faith", "resolutions-family", "bible-study", "personal-dev", "project-focus"],
  );
  assert.equal(decks[1].slides[0].title, "First fruits of the morning");
  assert.equal(decks[1].slides[0].body, "Open Scripture first.");
  assert.equal(decks[5].slides.length, 1);
  assert.equal(decks[5].slides[0].href, "/projects/p-1");
  assert.ok(highlight);
  assert.equal(highlight.category, "bible");
  assert.match(highlight.body, /Pause and trust/);
});

test("buildTodayStories falls back to resolution deck cards when resolutions doc is empty", () => {
  const deckCards: DeckCard[] = [
    { id: "c1", kind: "resolution", title: "", body: "I will finish what I start.", sort: 0, last_shown: null, saved_at: null },
    { id: "c2", kind: "resolution", title: "", body: "I will move my body daily.", sort: 1, last_shown: null, saved_at: null },
  ];
  const { decks, highlight } = buildTodayStories({
    day: "2026-12-24",
    focus: "Stay steady",
    heroLine: "2 tasks",
    artName: "ships",
    resolutionsDoc: null,
    deckCards,
    notebooks: [],
    notes: [],
    projects: [],
    areas: [],
    focuses: [],
    goals: [],
  });
  assert.deepEqual(decks.map((d) => d.id), ["today-focus", "resolutions-resolutions"]);
  assert.equal(decks[1].cardTitle, "Resolutions");
  assert.equal(decks[1].slides.length, 2);
  assert.equal(highlight, null);
});
