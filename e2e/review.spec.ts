import { expect, test, type Page } from "@playwright/test";

const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

// Ryan, 2026-12-15: the Review looks back (5 steps), then plans the week (6 steps, his deck's weekly flow).
test("Weekly Review: look back, then plan the week; it resumes where it was paused", async ({ page }, info) => {
  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "Weekly Review" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /1\. Last week/ })).toBeVisible();
  await expect(page.getByText("Look back", { exact: true })).toBeVisible();
  await expect(page.getByText("Plan the week", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Life Plan/ }).click();
  await expect(page.getByRole("heading", { name: /2\. Life Plan/ })).toBeVisible();
  await expect(page.getByText("Step 2 of 11")).toBeVisible();

  // Process Inbox, Upcoming Meetings, Chunk & Calendar and Full Week were folded into Plan the week.
  await expect(page.getByRole("button", { name: /Process Inbox|Upcoming Meetings|Chunk & Calendar|Full Week/ })).toHaveCount(0);

  await page.getByRole("button", { name: /^\d*\s*Batch$/ }).click();
  await page.getByRole("button", { name: "Pause & Save" }).click();
  await expect(page.getByText(/Saved at Step 7/)).toBeVisible();
  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "Batch", exact: true })).toBeVisible();

  await page.getByRole("button", { name: /Personal & launch/ }).click();
  await expect(page.locator("[data-pile]")).toBeVisible();
  await expect(page.locator("[data-day]")).toHaveCount(info.project.name === "mac" ? 7 : 1);
  await expect(page.getByRole("link", { name: /Set Week in Motion/ })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review.png`, fullPage: true });
  await noErrors(page);
});

test("a review paused under the old 9 steps resumes at the matching new step", async ({ page }) => {
  await page.goto("/review");
  await page.evaluate(() => { localStorage.removeItem("helm:review:step:v5"); localStorage.setItem("helm:review:step:v4", "3"); });
  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "Batch", exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("helm:review:step:v4"))).toBeNull();
});
