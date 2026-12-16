import { expect, test } from "@playwright/test";
import { localToday, rest, shiftDays, uid } from "./helpers";

// B6: Today's three sit at the top of Today (and only there), and End the day decides the rest.

test.beforeEach(async ({ context }) => {
  // Start each run with no picks for today, so earlier runs don't fill the three.
  const call = await rest(context);
  await call(`items?picked_for=eq.${localToday()}`, { picked_for: null, pick_rank: null }, "PATCH");
});

// Redesign (2026-12-16): Today's three left the hub; it is picked from the task card and shows as #1-#3 in Tasks.
test("pick three for today from the task card; Tasks marks them 1 to 3", async ({ page }) => {
  const today = localToday();
  const call = await rest(page.context());
  const [a, b, c, d] = ["Long run", "Stretch", "Plan meals", "Fold laundry"].map((t) => uid(t));
  for (const title of [a, b, c, d]) await call("items", { title, due_date: today });

  await page.goto("/actions?show=today");
  const card = page.getByRole("dialog", { name: "Task", exact: true });
  const close = () => card.getByRole("button", { name: "Close" }).first().click().catch(() => {});
  for (const [n, title] of [a, b, c].entries()) {
    await page.getByRole("button", { name: title }).first().click();
    await card.getByRole("button", { name: "Add to Today's three" }).click();
    await expect(card.getByRole("button", { name: "Remove from Today's three" })).toBeVisible();
    await close();
    await expect(page.getByText(`Today's three, number ${n + 1}`)).toBeAttached();
  }
  // Three picked: the fourth task's card no longer offers it.
  await page.getByRole("button", { name: d }).first().click();
  await expect(card.getByRole("button", { name: "Add to Today's three" })).toHaveCount(0);
  await close();
  const picked = await call<{ title: string; pick_rank: number }>(`items?picked_for=eq.${today}&select=title,pick_rank&order=pick_rank`);
  expect(picked.map((p) => p.title)).toEqual([a, b, c]);

  // And the card takes one out again.
  await page.reload();
  await page.getByRole("button", { name: b }).first().click();
  await card.getByRole("button", { name: "Remove from Today's three" }).click();
  await close();
  await expect.poll(async () => (await call(`items?picked_for=eq.${today}&select=id`)).length).toBe(2);
});

test("End the day: done, decide the rest, tomorrow's first focus, check in, close", async ({ page, context }, info) => {
  const today = localToday();
  const call = await rest(context);
  const [done, later] = [uid("Call the plumber"), uid("Write the report")];
  await call("items", { title: done, due_date: today });
  await call("items", { title: later, due_date: today });

  // The 4 PM prompt links straight to it.
  await page.goto("/actions?close=1");
  const dialog = page.getByRole("dialog", { name: "End the day" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("group", { name: `Decide ${done}` }).getByRole("button", { name: "Done" }).click();
  await expect(dialog.getByText("✓ Done")).toBeVisible();
  const moved = page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === "PATCH");
  await dialog.getByRole("group", { name: `Decide ${later}` }).getByRole("button", { name: "Tomorrow" }).click();
  expect((await moved).ok()).toBe(true);

  // Prompt times are set here and kept. Each device project sets its own time, so a run never "changes" to the same value.
  const at = info.project.name === "mac" ? "16:15" : "16:45";
  await dialog.getByText("Notification times").click();
  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/user_settings") && r.request().method() === "POST");
  await dialog.getByLabel("End the day (weekdays) at").fill(at);
  expect((await saved).ok()).toBe(true);
  await dialog.getByRole("button", { name: /^Next(:| \()/ }).click();

  // Tomorrow's first focus: the task just moved there becomes the first of tomorrow's three.
  await dialog.getByRole("radio", { name: later }).click();
  await expect(dialog.getByRole("radio", { name: later })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Next: check in" }).click();
  await dialog.getByRole("radiogroup", { name: "How Faith went" }).getByRole("radio", { name: "Good" }).click();
  await expect(dialog.getByRole("radiogroup", { name: "How Faith went" }).getByRole("radio", { name: "Good" })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("radio", { name: "Yes" }).click();
  await expect(dialog.getByRole("radio", { name: "Yes" })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Close the day" }).click();
  const closed = page.getByRole("dialog", { name: "Day closed" });
  await expect(closed.getByText(later)).toBeVisible();
  if (info.project.name === "mac") await page.screenshot({ path: "test-results/screens/mac-day-closed.png" });
  await closed.getByRole("button", { name: "Done" }).click();
  await expect(closed).toBeHidden();

  const [row] = await call<{ due_date: string; picked_for: string; pick_rank: number }>(`items?title=eq.${encodeURIComponent(later)}&select=due_date,picked_for,pick_rank`);
  expect(row).toEqual({ due_date: shiftDays(today, 1), picked_for: shiftDays(today, 1), pick_rank: 1 });
  const [finished] = await call<{ done_at: string | null }>(`items?title=eq.${encodeURIComponent(done)}&select=done_at`);
  expect(finished.done_at).not.toBeNull();
  const [checkin] = await call<{ closed_at: string | null; value_lived: string; area_ratings: Record<string, number> }>(
    `day_checkins?day=eq.${today}&select=closed_at,value_lived,area_ratings`);
  expect(checkin.closed_at).not.toBeNull();
  expect(checkin.value_lived).toBe("yes");
  expect(Object.values(checkin.area_ratings)).toContain(3);

  // The hub's Daily Review card opens it again (the day is closed now).
  await page.goto("/helm");
  const review = page.getByRole("region", { name: "Daily Review" });
  await expect(review).toContainText("✓ Day closed");
  await review.getByRole("button", { name: "Open Daily Review again" }).click();
  await page.getByRole("dialog", { name: "End the day" }).getByText("Notification times").click();
  await expect(page.getByRole("dialog", { name: "End the day" }).getByLabel("End the day (weekdays) at")).toHaveValue(at);
});

