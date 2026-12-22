import { expect, test } from "@playwright/test";
import { localToday, rest } from "./helpers";

// Part 4 Morning ritual (D1-D6): draft Life Plan cards in Life Plan, walk through the 5-step Morning ritual
// (Life plan swipe cards -> Financial vision -> Core 4 review -> Devotional -> Personal development check-off ->
// Morning preview with Helm daily brief and Up next Swap), then check Daily brief + Open story on Today.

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

test("Morning ritual: draft cards, complete 5 steps, swap Up next, open story", async ({ page, context }, info) => {
  const call = await rest(context);
  const day = localToday();
  await call("deck_cards?id=not.is.null", {}, "DELETE");
  await call(`day_checkins?day=eq.${day}`, {}, "DELETE");
  await call(`notes?entry_date=eq.${day}`, {}, "DELETE");

  // Seed two open tasks so Morning preview Up next & Swap have real tasks to work with.
  const [taskA] = await call<{ id: string }>("items?select=id", { title: `Morning primary ${info.project.name}`, due_date: day });
  const [taskB] = await call<{ id: string }>("items?select=id", { title: `Morning backup ${info.project.name}`, due_date: day });

  const shot = async (name: string) => {
    await page.screenshot({ path: `test-results/screens/${info.project.name}-morning-${name}.png` });
  };
  let drafted = 0;
  await page.route("**/api/ai/deck/draft", (route) => { drafted++; return route.fulfill({ json: DRAFT }); });
  await page.route("**/api/morning/brief", (route) =>
    route.fulfill({
      json: {
        day,
        daily_brief: "Two focused tasks today. Finish the primary move before lunch.",
        up_next_ids: [taskA.id],
        cached: false,
      },
    }),
  );

  // Draft Life Plan deck cards on /areas?tab=deck.
  await page.goto("/areas?tab=deck");
  for (const v of ["Faithfulness", "Kindness", "Mercy", "Truthfulness", "Discipline", "Joy"])
    await expect(page.getByRole("textbox", { name: `Value ${v}`, exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Draft cards from my documents" }).click();
  const draft = page.getByRole("region", { name: "Helm's draft" });
  await expect(draft.getByText("Helm's draft: 6 cards, 1 value lines")).toBeVisible();
  await draft.getByRole("button", { name: "Use these cards" }).click();
  await expect(draft).toHaveCount(0);
  expect(drafted).toBe(1);

  const resolutions = page.getByRole("region", { name: "Resolutions" });
  await expect(resolutions.getByRole("button", { name: /^Remove card / })).toHaveCount(4);
  await resolutions.getByRole("textbox", { name: "Add a Resolutions card" }).fill("I will read before I scroll.");
  await resolutions.getByRole("textbox", { name: "Add a Resolutions card" }).press("Enter");
  await expect(resolutions.getByRole("button", { name: /^Remove card / })).toHaveCount(5);

  // Open the 5-step Morning ritual from Today's play button.
  await page.goto("/helm");
  await page.getByRole("button", { name: "Morning ritual" }).click();
  const dialog = page.getByRole("dialog", { name: "Morning ritual" });
  await expect(dialog.getByText("Good")).toBeVisible();
  await shot("1-start");
  await dialog.getByRole("button", { name: /Let's go/ }).click();

  // Step 1: Life plan (5 cards: Purpose, Value, 3 Resolutions).
  await expect(dialog.getByText("Card 1 of 5")).toBeVisible();
  await expect(dialog.getByText(DRAFT.cards[0].body)).toBeVisible();
  await dialog.getByRole("button", { name: "Save this line" }).click();
  await expect(dialog.getByRole("button", { name: "Unsave this line" })).toBeVisible();
  await shot("2-life-plan");

  // Flip to Card 2 (Value) and pick Joy.
  await dialog.getByRole("button", { name: "Next card" }).click();
  await expect(dialog.getByText("Card 2 of 5")).toBeVisible();
  const valueGroup = dialog.getByRole("group", { name: "Today's value" });
  await valueGroup.getByRole("button", { name: "Joy" }).click();
  await expect(valueGroup.getByRole("button", { name: "Joy" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Continue" }).click();

  // Step 2: Financial vision.
  await expect(dialog.getByRole("heading", { name: "Financial vision" })).toBeVisible();
  await expect(dialog.getByText(DRAFT.cards[5].body)).toBeVisible();
  await shot("3-financial");
  await dialog.getByRole("button", { name: "Continue" }).click();

  // Step 3: Core 4 review.
  await expect(dialog.getByRole("heading", { name: "Core 4 review" })).toBeVisible();
  await shot("4-core4");
  await dialog.getByRole("button", { name: "Continue" }).click();

  // Step 4: Devotional with "How does this apply to me?".
  await expect(dialog.getByRole("heading", { name: "Devotional" })).toBeVisible();
  await dialog.getByRole("textbox", { name: "What did I just read?", exact: true }).fill("Proverbs 16:3");
  await dialog.getByRole("textbox", { name: "How does this apply to me?", exact: true }).fill("Commit the first hour to what matters.");
  await shot("5-devotional");
  await dialog.getByRole("button", { name: "Continue" }).click();

  // Step 5: Personal development check-off.
  await expect(dialog.getByRole("heading", { name: "Personal development" })).toBeVisible();
  await dialog.getByRole("checkbox", { name: "Reading or practice" }).check();
  await shot("6-personal-dev");
  await dialog.getByRole("button", { name: /Finish morning ritual/ }).click();

  // Morning preview: daily brief + Up next + Swap.
  await expect(dialog.getByText("Great start!")).toBeVisible();
  await expect(dialog.getByText("Two focused tasks today. Finish the primary move before lunch.")).toBeVisible();
  const upNext = dialog.getByRole("region", { name: "Up next" });
  await expect(upNext.getByText(`Morning primary ${info.project.name}`)).toBeVisible();
  await upNext.getByRole("button", { name: `Swap Morning primary ${info.project.name}` }).click();
  await upNext.getByRole("button", { name: new RegExp(`Morning backup ${info.project.name}`) }).click();
  await expect(upNext.getByText(`Morning backup ${info.project.name}`)).toBeVisible();
  await shot("7-preview");
  await dialog.getByRole("button", { name: /Open Today/ }).click();
  await expect(dialog).toHaveCount(0);

  // Verify persistence in DB.
  await expect.poll(async () => (await call<{ deck_read_at: string | null }>(`day_checkins?day=eq.${day}&select=deck_read_at`))[0]?.deck_read_at ?? null).not.toBeNull();
  const shown = await call(`deck_cards?kind=eq.resolution&last_shown=eq.${day}&select=id`);
  expect(shown).toHaveLength(3);
  const [joy] = await call<{ id: string }>("life_values?name=eq.Joy&select=id");
  const [saved] = await call<{ saved_at: string | null }>("deck_cards?kind=eq.mission&select=saved_at");
  expect(saved.saved_at).not.toBeNull();
  const [checkin] = await call<{
    value_id: string;
    personal_dev_done: boolean;
    morning_completed_at: string | null;
    up_next_ids: string[];
  }>(`day_checkins?day=eq.${day}&select=value_id,personal_dev_done,morning_completed_at,up_next_ids`);
  expect(checkin.value_id).toBe(joy.id);
  expect(checkin.personal_dev_done).toBe(true);
  expect(checkin.morning_completed_at).not.toBeNull();
  expect(checkin.up_next_ids).toEqual([taskB.id]);

  // Open story on Today: edit focus, flip to brief and Up next.
  await page.getByRole("button", { name: "Open story" }).click();
  const story = page.getByRole("dialog", { name: "Today's story" });
  await expect(story.getByText("01 / Today's focus")).toBeVisible();
  await story.getByRole("button", { name: /Next: Daily brief/ }).click();
  await expect(story.getByText("02 / Daily brief")).toBeVisible();
  await story.getByRole("button", { name: /Next: Up next/ }).click();
  await expect(story.getByText(`Morning backup ${info.project.name}`)).toBeVisible();
  await story.getByRole("button", { name: /Back to Today/ }).click();
  await expect(story).toHaveCount(0);

  // Clean up test items.
  await call(`items?id=in.(${taskA.id},${taskB.id})`, {}, "DELETE");
});
