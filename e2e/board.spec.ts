import { expect, test, type Page } from "@playwright/test";

const uid = (p: string) => `${p} ${Date.now().toString(36)}`;
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

test("Tasks quick-add creates a task for today and completing removes it", async ({ page }) => {
  const title = uid("Review weekly goals");
  await page.goto("/actions?show=today");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  const input = page.getByPlaceholder("Add a task for today");
  await input.fill(title);
  await input.press("Enter");
  await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: `Mark ${title} complete`, exact: true }).check();
  await expect(page.getByRole("button", { name: title })).toHaveCount(0);
  await noErrors(page);
});
