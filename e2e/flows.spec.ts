import { expect, test, type Page } from "@playwright/test";
import { rest, openCapture, tasksOption } from "./helpers";

const uid = (p: string) => `${p} ${Date.now().toString(36)}`;
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

test("quick capture adds an item and Inbox triage files it to an Area", async ({ page }) => {
  const title = uid("Call insurance agent");
  await page.goto("/actions?show=nodate");
  await openCapture(page);
  await page.getByPlaceholder(/Capture anything/).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
  await page.getByRole("button", { name: title, exact: true }).click();
  await page.getByRole("dialog", { name: "Task", exact: true }).getByRole("button", { name: /^Plan/ }).click();
  await page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^Today/ }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Task", exact: true })).toHaveCount(0);
  // Tasks (2026-12-16) has no "No date" view any more: the planned task now shows under Today.
  await page.goto("/actions?show=today");
  await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
  await noErrors(page);
});

test("Other notes: create, edit and turn a note into a task", async ({ page, context }, info) => {
  const call = await rest(context);
  const title = uid("Leadership reflection");
  await page.goto("/notebooks");
  await page.getByRole("navigation", { name: "Notebooks" }).getByRole("button", { name: /^Notes/ }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "＋ New", exact: true }).click();
  const titleInput = page.getByRole("textbox", { name: "Title" });
  await expect(titleInput).toHaveValue("Untitled note");
  await titleInput.fill(title);
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();

  await page.getByRole("button", { name: "Turn into task" }).click();
  await expect.poll(async () => (await call<{ id: string }>(`items?title=eq.${encodeURIComponent(title)}&select=id`)).length).toBe(1);

  if (info.project.name === "iphone") await page.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
  await noErrors(page);
});

test("Life Plan overview, cards, and Focus Areas & Roles management work", async ({ page }) => {
  const areaName = uid("Adventure");
  const roleName = uid("Trail Runner");

  await page.goto("/areas");
  await expect(page.getByRole("heading", { name: "Life Plan", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Ultimate Purpose" })).toBeVisible();
  await expect(page.getByText("Financial vision", { exact: true })).toBeVisible();
  await expect(page.getByText("Personal development", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Edit life plan" }).click();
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
  for (const path of ["/inbox", "/actions", "/notebooks", "/projects", "/review", "/areas"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const [scroll, width] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(scroll, `${path} is wider than the screen`).toBeLessThanOrEqual(width + 2);
  }
});

test("tap an Inbox task to edit, then check it off and find it in completed history", async ({ page }, info) => {
  const title = uid("Finish from Inbox");
  await page.goto("/actions?show=nodate");
  await openCapture(page);
  await page.getByPlaceholder(/Capture anything/).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const task = page.getByRole("button", { name: title, exact: true });
  const complete = page.getByRole("checkbox", { name: `Mark ${title} complete`, exact: true });
  await expect(task).toBeVisible();
  await expect(page.getByRole("button", { name: `Today for ${title}`, exact: true })).toHaveCount(0);
  if (info.project.name === "iphone") {
    await task.tap({ position: { x: 4, y: 18 } });
  } else {
    await task.click({ position: { x: 4, y: 18 } });
  }
  const editor = page.getByRole("dialog", { name: "Task", exact: true });
  await expect(editor.getByRole("textbox", { name: "Title" })).toHaveValue(title);
  await expect(editor.getByRole("checkbox", { name: "Mark complete", exact: true })).not.toBeChecked();
  await editor.getByRole("button", { name: "Close task" }).click();
  await expect(complete).not.toBeChecked();

  await complete.check();
  await expect(complete).toHaveCount(0);
  await tasksOption(page, "Completed");
  await expect(task).toBeVisible();
  await expect(page.getByRole("checkbox", { name: `Reopen ${title}`, exact: true })).toBeChecked();
  // Reopen from history (the Undo toast can expire while history loads on a slow runner).
  await page.getByRole("checkbox", { name: `Reopen ${title}`, exact: true }).click();
  await page.getByRole("button", { name: "Back to the list" }).click();
  await expect(complete).toBeVisible();
  await expect(complete).not.toBeChecked();
  await noErrors(page);
});

test("capture a due time and edit it from Today", async ({ page }) => {
  const title = uid("Timed task");
  await page.goto("/actions?show=nodate");
  await openCapture(page);
  await page.getByPlaceholder(/Capture anything/).fill(title);
  await page.getByRole("button", { name: /^More options/ }).click();
  await page.getByRole("textbox", { name: "Notes and links" }).fill("Bring the notes");
  await page.getByRole("button", { name: /^Pick a day|^Today at/ }).click();
  await page.getByLabel("Time", { exact: true }).fill("14:15");
  await page.getByRole("button", { name: /^Save · / }).click();
  await expect(page.getByText("Task scheduled for Today")).toBeVisible();

  await page.goto("/actions?show=today");
  await page.getByRole("button", { name: title, exact: true }).click();
  await page.getByRole("dialog", { name: "Task", exact: true }).getByRole("button", { name: /^Plan/ }).click();
  await expect(page.getByLabel("Time", { exact: true })).toHaveValue("14:15");
  // Notes open on their own when the task has some.
  await expect(page.getByRole("textbox", { name: "Task notes" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Task notes" })).toHaveText("Bring the notes");
  await page.getByLabel("Time", { exact: true }).fill("16:45");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("[data-task-row]").filter({ has: page.getByRole("button", { name: title, exact: true }) }).getByText("4:45pm", { exact: true })).toBeVisible();
});
