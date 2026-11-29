import { expect, test, type Page } from "@playwright/test";

const uid = (p: string) => `${p} ${Date.now().toString(36)}`;
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

test("quick capture adds an item and Inbox triage files it to an Area", async ({ page }) => {
  const title = uid("Call insurance agent");
  await page.goto("/inbox");
  await page.getByRole("button", { name: "+ Quick Capture" }).click();
  await page.getByPlaceholder(/What's on your mind/).fill(title);
  await page.getByRole("button", { name: /Save to Inbox/ }).click();

  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page.getByRole("button", { name: /File & Next/ }).click();
  await expect(page.getByRole("button", { name: new RegExp(title) })).toHaveCount(0);
  await noErrors(page);
});

test("Notes workspace creates, edits, and turns a note into a task", async ({ page }, info) => {
  const title = uid("Leadership reflection");
  await page.goto("/bench");
  await page.getByRole("button", { name: "+ New Note" }).first().click();
  const titleInput = page.getByPlaceholder("Note title…");
  await expect(titleInput).toBeVisible();
  await titleInput.fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await page.getByRole("button", { name: "Turn into Task" }).click();
  await expect(page.getByText("Created task from note")).toBeVisible();

  if (info.project.name === "iphone") {
    await page.getByRole("button", { name: "← Notes" }).click();
  }
  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
  await noErrors(page);
});

test("Life Plan tabs and Focus Areas & Roles management work", async ({ page }) => {
  const areaName = uid("Adventure");
  const roleName = uid("Trail Runner");

  await page.goto("/areas");
  await expect(page.getByRole("heading", { name: "Life Plan" })).toBeVisible();
  await page.getByRole("button", { name: "Financial Focus (Think & Grow Rich)" }).click();
  await expect(page.getByText("Think & Grow Rich — Financial Focus & Vision")).toBeVisible();

  await page.getByRole("button", { name: "Focus Areas & Roles" }).click();
  await page.getByPlaceholder("Add new Focus Area…").fill(areaName);
  await page.getByRole("button", { name: "+ Add Area" }).click();
  await expect(page.locator("main").getByRole("link", { name: areaName })).toBeVisible();

  await page.getByPlaceholder(`Add role under ${areaName}…`).fill(roleName);
  await page.getByRole("button", { name: "+ Role" }).last().click();
  await expect(page.locator("main").getByText(roleName)).toBeVisible();
  await noErrors(page);
});

test("no page scrolls sideways across core Helm routes", async ({ page }) => {
  for (const path of ["/inbox", "/actions", "/bench", "/projects", "/review", "/areas"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const [scroll, width] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(scroll, `${path} is wider than the screen`).toBeLessThanOrEqual(width + 2);
  }
});
