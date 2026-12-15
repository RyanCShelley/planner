import { expect, test, type Page } from "@playwright/test";
import { localToday, makeGoal, rest, shiftDays, uid } from "./helpers";

// B6: Today's three sit at the top of Today (and only there), and End the day decides the rest.
const three = (page: Page) => page.getByRole("region", { name: "Today's three" });
const picker = (page: Page) => page.getByRole("combobox", { name: "Add to Today's three" });

test.beforeEach(async ({ context }) => {
  // Start each run with no picks for today, so earlier runs don't fill the three.
  const call = await rest(context);
  await call(`items?picked_for=eq.${localToday()}`, { picked_for: null, pick_rank: null }, "PATCH");
});

test("pick three for today; they pin to the top and leave the lists below", async ({ page, context }, info) => {
  const today = localToday();
  const { call, goal } = await makeGoal(context, uid("Run a 10K"));
  const [a, b, c, d] = ["Long run", "Stretch", "Plan meals", "Fold laundry"].map((t) => uid(t));
  await call("items", { title: a, due_date: today, goal_id: goal.id, area_id: goal.area_id });
  for (const title of [b, c, d]) await call("items", { title, due_date: today });

  await page.goto("/actions");
  // Goal-linked tasks are offered first.
  // (Other tests leave tasks on today too, so check that no plain task comes before a goal-linked one.)
  await expect(picker(page).locator("option", { hasText: a })).toHaveText(new RegExp(`^${a} · toward`));
  const labels = (await picker(page).locator("option").allTextContents()).slice(1);
  const linked = labels.map((l) => l.includes(" · toward "));
  expect(linked.indexOf(false) === -1 || linked.lastIndexOf(true) < linked.indexOf(false)).toBe(true);
  for (const title of [a, b, c]) {
    await picker(page).selectOption({ label: (await picker(page).locator("option", { hasText: title }).textContent())! });
    await expect(three(page).getByRole("button", { name: title, exact: true })).toBeVisible();
  }
  await expect(picker(page)).toHaveCount(0);
  await expect(three(page)).toContainText("0 of 3 done");
  // A pick shows once: not again under Anytime, and not inside an area group.
  await expect(page.getByRole("button", { name: a, exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "By area" }).click();
  await expect(page.getByRole("button", { name: a, exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "List", exact: true }).click();
  if (info.project.name === "mac") await page.screenshot({ path: "test-results/screens/mac-today-three.png" });

  // Picks survive a reload, and the task card can take one out again.
  await page.reload();
  await expect(three(page).getByRole("button", { name: b, exact: true })).toBeVisible();
  await page.getByRole("button", { name: b, exact: true }).click();
  await page.getByRole("dialog", { name: "Task", exact: true }).getByRole("button", { name: "Remove from Today's three" }).click();
  await page.getByRole("dialog", { name: "Task", exact: true }).getByRole("button", { name: "Close" }).first().click().catch(() => {});
  await expect(three(page).getByRole("button", { name: b, exact: true })).toHaveCount(0);
  await expect(three(page)).toContainText("0 of 2 done");
  await expect(page.getByRole("button", { name: d, exact: true })).toBeVisible();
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

  await page.getByRole("button", { name: "End the day" }).click();
  await page.getByRole("dialog", { name: "End the day" }).getByText("Notification times").click();
  await expect(page.getByRole("dialog", { name: "End the day" }).getByLabel("End the day (weekdays) at")).toHaveValue(at);
});

