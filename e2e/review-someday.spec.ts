import { expect, test } from "@playwright/test";
import { localToday, mondayOf, rest, shiftDays, uid } from "./helpers";

// Someday / Maybe holds only tasks marked that way; the Inbox is processed in its own Review step.
test("Process Inbox parks a task in Someday / Maybe, which leaves the Inbox and shows only there", async ({ page, context }, info) => {
  const call = await rest(context);
  const park = uid("Learn to sail");
  const plan = uid("Call the plumber");
  const plain = uid("Unsorted idea");
  await call("items", [{ title: park }, { title: plan }, { title: plain }]);

  await page.goto("/review");
  await page.getByRole("button", { name: /Process Inbox/ }).click();
  await expect(page.getByRole("heading", { name: /4\. Process Inbox/ })).toBeVisible();

  const row = (t: string) => page.locator("div.rounded-xl").filter({ has: page.getByText(t, { exact: true }) });
  // Step 4 acts on selected tasks (the bar at the bottom); Mac rows also have a ⋯ menu.
  const bar = page.getByRole("toolbar", { name: "Selected tasks" });
  await page.getByLabel(`Select ${park}`).check();
  if (info.project.name === "iphone") await bar.getByRole("button", { name: "More actions" }).click();
  await bar.getByRole("button", { name: "Someday" }).click();
  await expect(page.getByText(park, { exact: true })).toHaveCount(0);
  if (info.project.name === "mac") {
    await page.getByRole("button", { name: `Actions for ${plan}` }).click();
    await page.getByRole("menuitem", { name: "Next Week" }).click();
  } else {
    await page.getByLabel(`Select ${plan}`).check();
    await bar.getByRole("button", { name: "Next wk" }).click();
  }
  await expect(page.getByText(plan, { exact: true })).toHaveCount(0);
  // Next Week plans the whole coming Mon–Sun week (a window), not next Monday.
  const [planned] = await call<{ due_date: string; due_window: string | null }>(`items?title=eq.${encodeURIComponent(plan)}&select=due_date,due_window`);
  expect(planned).toEqual({ due_date: shiftDays(mondayOf(localToday()), 13), due_window: "week" });
  await expect(page.getByText(plain, { exact: true })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review-process-inbox.png`, fullPage: true });

  // Someday lists only the parked task, not the rest of the unscheduled Inbox.
  await page.getByRole("button", { name: /Someday \/ Maybe/ }).click();
  await expect(page.getByRole("heading", { name: /9\. Someday/ })).toBeVisible();
  await expect(page.getByText(park, { exact: true })).toBeVisible();
  await expect(page.getByText(plain, { exact: true })).toHaveCount(0);
  await expect(page.getByText(plan, { exact: true })).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review-someday.png`, fullPage: true });

  // It is out of the Inbox page too, and Back to Inbox returns it there.
  await page.goto("/inbox");
  await expect(page.getByText(plain, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(park, { exact: true })).toHaveCount(0);
  await page.goto("/review");
  await page.getByRole("button", { name: /Someday \/ Maybe/ }).click();
  await row(park).getByRole("button", { name: "Back to Inbox" }).click();
  await expect(page.getByText(park, { exact: true })).toHaveCount(0);
  await page.goto("/inbox");
  await expect(page.getByText(park, { exact: true }).first()).toBeVisible();
});

test("the row menu offers Someday / Maybe", async ({ page, context }, info) => {
  test.skip(info.project.name !== "mac", "The row menu is the Mac interaction; iPhone uses the same list in the swipe sheet");
  const call = await rest(context);
  const title = uid("Read Augustine");
  await call("items", { title });
  await page.goto("/inbox");
  await page.getByRole("button", { name: `Move ${title}` }).click();
  await page.getByRole("menuitem", { name: "Someday / Maybe" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Moved to Someday / Maybe" })).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
});
