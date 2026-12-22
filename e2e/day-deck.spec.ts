import { expect, test } from "@playwright/test";
import { localToday, rest } from "./helpers";

// Ryan (2026-12-15): the Life Plan as a short, rotating Stories deck on Today, then Start the day.
// Helm's draft is mocked; the cards he keeps, the read, and the rotation are saved for real and read back.

const DRAFT = {
  cards: [
    { kind: "mission", title: "Chief aim", body: "Lead my family and my company with faith, courage and generosity." },
    { kind: "resolution", title: "", body: "I will finish what I start before I start something new." },
    { kind: "resolution", title: "", body: "I will speak well of people who are not in the room." },
    { kind: "resolution", title: "", body: "I will be home and present from 5 to 9." },
    { kind: "resolution", title: "", body: "I will move my body every day." },
    { kind: "financial", title: "Financial Focus", body: "I give value first and expect to be paid well for it." },
  ],
  values: [{ name: "Kindness", looks_like: "Assume the best and say the generous thing first." }],
};

test("Life Plan deck: draft the cards, play the short stack, start the day", async ({ page, context }, info) => {
  const call = await rest(context);
  const day = localToday();
  // Mac and iPhone share one test user: start each run with no cards and no check-in today.
  await call("deck_cards?id=not.is.null", {}, "DELETE");
  await call(`day_checkins?day=eq.${day}`, {}, "DELETE");

  const shot = async (name: string) => {
    const size = page.viewportSize()!;
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: size.width, height: Math.max(size.height, height) });
    await page.screenshot({ path: `test-results/screens/${info.project.name}-deck-${name}.png` });
    await page.setViewportSize(size);
  };
  let drafted = 0;
  await page.route("**/api/ai/deck/draft", (route) => { drafted++; return route.fulfill({ json: DRAFT }); });

  // No cards yet: Today offers Set up, which opens the Life Plan's Daily deck tab.
  await page.goto("/helm");
  await page.getByRole("button", { name: "Morning ritual" }).click();
  const ring = page.getByRole("region", { name: "Your Life Plan" });
  await ring.getByRole("link", { name: "Set up" }).click();
  await expect(page).toHaveURL(/\/areas\?tab=deck/);

  // His six values are seeded.
  for (const v of ["Faithfulness", "Kindness", "Mercy", "Truthfulness", "Discipline", "Joy"])
    await expect(page.getByRole("textbox", { name: `Value ${v}`, exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Draft cards from my documents" }).click();
  const draft = page.getByRole("region", { name: "Helm's draft" });
  await expect(draft.getByText("Helm's draft: 6 cards, 1 value lines")).toBeVisible();
  await shot("1-draft");
  await draft.getByRole("button", { name: "Use these cards" }).click();
  await expect(draft).toHaveCount(0);
  expect(drafted).toBe(1);

  const resolutions = page.getByRole("region", { name: "Resolutions" });
  await expect(resolutions.getByRole("button", { name: /^Remove card / })).toHaveCount(4);
  await expect(page.getByRole("textbox", { name: "What Kindness looks like" })).toHaveValue(DRAFT.values[0].looks_like);
  // He adds one of his own.
  await resolutions.getByRole("textbox", { name: "Add a Resolutions card" }).fill("I will read before I scroll.");
  await resolutions.getByRole("textbox", { name: "Add a Resolutions card" }).press("Enter");
  await expect(resolutions.getByRole("button", { name: /^Remove card / })).toHaveCount(5);
  await shot("2-editor");
  const cards = await call<{ kind: string }>("deck_cards?select=kind");
  expect(cards.filter((c) => c.kind === "resolution")).toHaveLength(5);
  expect(cards.filter((c) => c.kind === "mission")).toHaveLength(1);

  // Today: the ring, then the player.
  await page.goto("/helm");
  await page.getByRole("button", { name: "Morning ritual" }).click();
  await expect(ring.getByText(/cards · about a minute/)).toBeVisible();
  await shot("3-today");
  await ring.getByRole("button", { name: "Play your Life Plan" }).click();
  const player = page.getByRole("dialog", { name: "Your Life Plan" });
  // Mission comes first; he saves the line.
  await expect(player.getByText(DRAFT.cards[0].body)).toBeVisible();
  await player.getByRole("button", { name: "Save this line" }).click();
  await expect(player.getByRole("button", { name: "Unsave this line" })).toBeVisible();
  await shot("4-mission");

  // 1 mission + value + 3 resolutions + financial + core four + finish = 8 slides.
  await expect(player.getByText("1 of 8")).toBeVisible();
  for (let n = 0; n < 7; n++) {
    if (await player.getByRole("group", { name: "Today's value" }).isVisible()) {
      await player.getByRole("group", { name: "Today's value" }).getByRole("button", { name: "Joy" }).click();
      await expect(player.getByRole("group", { name: "Today's value" }).getByRole("button", { name: "Joy" })).toHaveAttribute("aria-pressed", "true");
      await expect(player.getByText("Joy", { exact: true })).toHaveCount(2);
      await shot("5-value");
    }
    await player.getByRole("button", { name: "Next card" }).click();
  }
  await expect(player.getByText("Plan read.")).toBeVisible();
  await expect(player.getByText(/1 day in a row/)).toBeVisible();
  await shot("6-finish");
  await player.getByRole("button", { name: "Start the day →" }).click();
  await expect(player).toHaveCount(0);

  await expect.poll(async () => (await call<{ deck_read_at: string | null }>(`day_checkins?day=eq.${day}&select=deck_read_at`))[0]?.deck_read_at ?? null).not.toBeNull();
  const shown = await call(`deck_cards?kind=eq.resolution&last_shown=eq.${day}&select=id`);
  expect(shown).toHaveLength(3);
  const [joy] = await call<{ id: string }>("life_values?name=eq.Joy&select=id");
  const [saved] = await call<{ saved_at: string | null }>(`deck_cards?kind=eq.mission&select=saved_at`);
  expect(saved.saved_at).not.toBeNull();
  const [checkin] = await call<{ value_id: string }>(`day_checkins?day=eq.${day}&select=value_id`);
  expect(checkin.value_id).toBe(joy.id);

  // Start the day: the Life Plan is ticked; he ticks the rest and the card says the day is started.
  const start = page.getByRole("region", { name: "Start the day" });
  await expect(start.getByRole("checkbox", { name: "Read my Life Plan" })).toBeChecked();
  await expect(ring.getByRole("button", { name: /Play again/ })).toBeVisible();
  await expect(ring.getByText("✓ Read today")).toBeVisible();
  for (const step of ["Devotional", "Personal development", "Look over today"]) {
    await start.getByRole("checkbox", { name: step }).click();
    await expect(start.getByRole("checkbox", { name: step })).toBeChecked();
  }
  await expect(start.getByText("Day started")).toBeVisible();
  const [done] = await call<{ start_done: string[] }>(`day_checkins?day=eq.${day}&select=start_done`);
  expect([...done.start_done].sort()).toEqual(["devotional", "growth", "review"]);
  await shot("7-day-started");
});
