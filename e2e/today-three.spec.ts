import { expect, test, type Page } from "@playwright/test";
import { localToday, makeGoal, rest, shiftDays, uid } from "./helpers";

// B6: Today's three sit at the top of Today (and only there), and the evening close moves the rest on.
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

test("closing the day ticks off what got done and moves the rest to tomorrow", async ({ page, context }, info) => {
  const today = localToday();
  const call = await rest(context);
  const [done, later] = [uid("Call the plumber"), uid("Write the report")];
  await call("items", { title: done, due_date: today });
  await call("items", { title: later, due_date: today });

  // The evening prompt links straight to the close.
  await page.goto("/actions?close=1");
  const dialog = page.getByRole("dialog", { name: "Close the day" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("checkbox", { name: `Done: ${done}` }).check();
  await expect(dialog.getByRole("checkbox", { name: `Done: ${done}` })).toBeDisabled();
  if (info.project.name === "mac") await page.screenshot({ path: "test-results/screens/mac-close-day.png" });

  // Prompt times are set here and kept.
  // Each device project sets its own time, so a run never "changes" to the value it already has.
  const at = info.project.name === "mac" ? "21:15" : "21:45";
  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/user_settings") && r.request().method() === "POST");
  await dialog.getByLabel("Close the day at").fill(at);
  expect((await saved).ok()).toBe(true);

  const moved = page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === "PATCH");
  await dialog.getByRole("button", { name: /^Move \d+ to tomorrow$/ }).click();
  expect((await moved).ok()).toBe(true);
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: later, exact: true })).toHaveCount(0);
  const [row] = await call<{ due_date: string }>(`items?title=eq.${encodeURIComponent(later)}&select=due_date`);
  expect(row.due_date).toBe(shiftDays(today, 1));
  const [finished] = await call<{ done_at: string | null }>(`items?title=eq.${encodeURIComponent(done)}&select=done_at`);
  expect(finished.done_at).not.toBeNull();

  await page.getByRole("button", { name: "Close the day" }).click();
  await expect(page.getByRole("dialog", { name: "Close the day" }).getByLabel("Close the day at")).toHaveValue(at);
});
