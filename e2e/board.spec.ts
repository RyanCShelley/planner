import { expect, test, type Page } from "@playwright/test";

const uid = (p: string) => `${p} ${Date.now().toString(36)}`;
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

test("Today quick-add creates a task and completing removes it", async ({ page }, info) => {
  const title = uid("Review weekly goals");
  await page.goto("/actions");
  await expect(page.getByRole("heading", { name: "Today" }).first()).toBeVisible();

  if (info.project.name === "iphone") {
    await page.getByRole("button", { name: "Quick Capture", exact: true }).click();
    await page.getByRole("textbox", { name: "Task text" }).fill(title);
    await page.getByRole("button", { name: /^Schedule:/ }).click();
    await page.getByLabel("Choose date", { exact: true }).click();
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await page.getByRole("button", { name: "Schedule", exact: true }).click();
  } else {
    const input = page.getByPlaceholder("Add a task for today");
    await input.fill(title);
    await input.press("Enter");
  }
  await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: `Mark ${title} complete`, exact: true }).check();
  await expect(page.getByRole("button", { name: title })).toHaveCount(0);
  await noErrors(page);
});

test("Calendar toggles between 24 Hour and Slots views", async ({ page }, info) => {
  await page.goto("/actions");
  if (info.project.name === "iphone") {
    await page.getByRole("group", { name: "Today view" }).getByRole("button", { name: "Calendar" }).click();
    await expect(page.getByRole("button", { name: "Agenda", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "24 Hour" }).click();
  }
  await expect(page.getByText("6 AM")).toBeVisible();
  await expect(page.getByText("11 PM")).toBeVisible();

  await page.getByRole("button", { name: /Morning \/ Midday \/ Evening|Slots/ }).click();
  await expect(page.getByText("Midday", { exact: true })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-today-slots.png`, fullPage: true });

  await page.getByRole("button", { name: "24 Hour" }).click();
  await expect(page.getByText("6 AM")).toBeVisible();
  await noErrors(page);
});
