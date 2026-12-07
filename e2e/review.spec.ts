import { expect, test, type Page } from "@playwright/test";

const uid = (p: string) => `${p} ${Date.now().toString(36)}`;
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

test("10-step Monday-start Weekly Review navigates cleanly and gathers loose ends", async ({ page }, info) => {
  const loose = uid("Return library books");

  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "Weekly Review" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /1\. Last week/ })).toBeVisible();
  await page.getByRole("button", { name: /Life Plan/ }).click();
  await expect(page.getByRole("heading", { name: /2\. Life Plan/ })).toBeVisible();

  await page.getByRole("button", { name: /Gather Loose Ends/ }).click();
  await page.getByPlaceholder(/Add loose paper/).fill(loose);
  await page.getByRole("button", { name: "+ Add" }).click();
  await expect(page.getByText(loose)).toBeVisible();

  await page.getByRole("button", { name: "Pause & Save" }).click();
  await expect(page.getByText(/Saved at Step 3/)).toBeVisible();

  await page.getByRole("button", { name: /Chunk & Calendar/ }).click();
  // The week planner: the shared calendar on next week (Week view on a Mac, one day on iPhone).
  await expect(page.locator("[data-pile]")).toBeVisible();
  await expect(page.locator("[data-day]")).toHaveCount(info.project.name === "mac" ? 7 : 1);

  await page.getByRole("button", { name: /Full Week & Launch/ }).click();
  await expect(page.getByRole("link", { name: /Set Week in Motion/ })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review.png`, fullPage: true });
  await noErrors(page);
});
