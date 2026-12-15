import { expect, test, type Page } from "@playwright/test";

const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

test("9-step Monday-start Weekly Review navigates cleanly and resumes where it was paused", async ({ page }, info) => {
  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "Weekly Review" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /1\. Last week/ })).toBeVisible();
  await page.getByRole("button", { name: /Life Plan/ }).click();
  await expect(page.getByRole("heading", { name: /2\. Life Plan/ })).toBeVisible();

  // Gather Loose Ends, Process Notes and Suggest Fit were removed on 2026-12-15.
  await expect(page.getByRole("button", { name: /Gather Loose Ends|Process Notes/ })).toHaveCount(0);
  await expect(page.getByText("Step 2 of 9")).toBeVisible();

  await page.getByRole("button", { name: /Process Inbox/ }).click();
  await page.getByRole("button", { name: "Pause & Save" }).click();
  await expect(page.getByText(/Saved at Step 3/)).toBeVisible();
  await page.goto("/review");
  await expect(page.getByRole("heading", { name: /3\. Process Inbox/ })).toBeVisible();

  await page.getByRole("button", { name: /Chunk & Calendar/ }).click();
  // The week planner: the shared calendar on next week (Week view on a Mac, one day on iPhone).
  await expect(page.locator("[data-pile]")).toBeVisible();
  await expect(page.locator("[data-day]")).toHaveCount(info.project.name === "mac" ? 7 : 1);
  await expect(page.getByRole("button", { name: /Suggest Fit/ })).toHaveCount(0);

  await page.getByRole("button", { name: /Full Week & Launch/ }).click();
  await expect(page.getByRole("link", { name: /Set Week in Motion/ })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review.png`, fullPage: true });
  await noErrors(page);
});
