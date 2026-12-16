import { expect, test, type Locator, type Page } from "@playwright/test";
import { addTaskOnTasksPage } from "./helpers";

// Moving tasks: drag and drop on a Mac (the Week board's days, Tasks and areas in the sidebar), the row menu as
// the keyboard alternative, and swipe to schedule or delete on iPhone. Every move and delete offers Undo.
const uid = (p: string) => `${p} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

async function addToInbox(page: Page, title: string) {
  await page.goto("/actions?show=nodate");
  await page.getByRole("button", { name: "Quick Capture", exact: true }).click();
  const capture = page.getByRole("dialog", { name: "Quick Capture" });
  await capture.getByRole("textbox", { name: "Task text" }).fill(title);
  await capture.getByRole("button", { name: "Save", exact: true }).click();
  await expect(capture).toHaveCount(0);
  await expect(inboxRow(page, title)).toBeVisible();
}

/** A task for today, on Tasks > Today: moving it to another day takes it out of the view. */
async function addForToday(page: Page, title: string) {
  await page.goto("/actions?show=today");
  await addTaskOnTasksPage(page, title);
  await expect(inboxRow(page, title)).toBeVisible();
}

// "Inbox" here is Tasks > All active, where an undated capture lands.
const inboxRow = (page: Page, title: string) =>
  page.locator("[data-task-row]").filter({ has: page.getByRole("button", { name: title, exact: true }) });
const localToday = (page: Page) => page.evaluate(() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
});

test.describe("Mac: drag and drop", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "mac", "Dragging is the Mac interaction"));

  test("drag a task onto a day on the week board, undo it, then back to Not scheduled", async ({ page }) => {
    const title = uid("Draft the newsletter");
    await addToInbox(page, title);
    await page.getByRole("group", { name: "View" }).getByRole("button", { name: "Week" }).click();
    const pile = page.getByRole("region", { name: "Not scheduled" });
    const t = await localToday(page);
    const weekday = new Date(`${t}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" });
    const today = page.getByRole("region", { name: `${weekday} ${Number(t.slice(8))}` });

    await pile.getByRole("button", { name: title }).dragTo(today);
    await expect(page.getByRole("status").filter({ hasText: `Moved to ${weekday}` })).toBeVisible();
    await expect(today.getByRole("button", { name: title })).toBeVisible();
    await expect(pile.getByRole("button", { name: title })).toHaveCount(0);
    await page.screenshot({ path: "test-results/screens/mac-drag-to-day.png" });

    // Undo puts it straight back.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(pile.getByRole("button", { name: title })).toBeVisible();

    // On a day, then dragged back to Not scheduled; saved, not just shown.
    await pile.getByRole("button", { name: title }).dragTo(today);
    await expect(today.getByRole("button", { name: title })).toBeVisible();
    await today.getByRole("button", { name: title }).dragTo(pile);
    await expect(page.getByRole("status").filter({ hasText: "Moved to Not scheduled" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("region", { name: "Not scheduled" }).getByRole("button", { name: title })).toBeVisible();
    await noErrors(page);
  });

  test("drag onto an area and onto Tasks in the sidebar", async ({ page }) => {
    const title = uid("Plan the offsite");
    await addToInbox(page, title);
    const sidebar = page.locator("aside");

    await inboxRow(page, title).dragTo(sidebar.getByRole("link", { name: "Faith", exact: true }));
    await expect(page.getByRole("status").filter({ hasText: "Moved to Faith" })).toBeVisible();
    await expect(inboxRow(page, title).getByText("Faith", { exact: true })).toBeVisible();

    await inboxRow(page, title).dragTo(sidebar.getByRole("link", { name: /^Tasks/ }));
    await expect(page.getByRole("status").filter({ hasText: "Moved to Today" })).toBeVisible();
    await page.goto("/actions?show=today");
    await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
    await noErrors(page);
  });

  test("the row menu moves and deletes by keyboard, with Undo", async ({ page }) => {
    const title = uid("Renew passport");
    await addForToday(page, title);
    const menuButton = page.getByRole("button", { name: `Move ${title}` });
    await menuButton.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: `Move ${title}` });
    await expect(menu.getByRole("menuitem", { name: "Today" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "Tomorrow" })).toBeFocused();
    await page.screenshot({ path: "test-results/screens/mac-row-menu.png" });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "Moved to Tomorrow" })).toBeVisible();
    await expect(inboxRow(page, title)).toHaveCount(0);

    // Show it under All, where the menu offers No date and Delete.
    await page.goto("/actions?show=all");
    await page.getByRole("button", { name: `Move ${title}` }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Task deleted" })).toBeVisible();
    await expect(page.getByRole("button", { name: title, exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();

    await page.getByRole("button", { name: `Move ${title}` }).click();
    await page.getByRole("menuitem", { name: "No date" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Date removed" })).toBeVisible();
    await noErrors(page);
  });
});

/** A real touch swipe (Chromium touch events), so the gesture code runs as it does on an iPhone. */
async function swipe(page: Page, target: Locator, dx: number, steps = 8) {
  await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = (await target.boundingBox())!;
  const y = box.y + box.height / 2;
  const x = box.x + box.width / 2;
  const cdp = await page.context().newCDPSession(page);
  const point = (px: number) => [{ x: px, y, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(x) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(x + (dx * i) / steps) });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test.describe("iPhone: swipe", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "iphone", "Swiping is the iPhone interaction"));

  test("swipe right to schedule; a short swipe snaps back and opens nothing", async ({ page }) => {
    const title = uid("Pick up dry cleaning");
    await addForToday(page, title);
    const row = inboxRow(page, title);

    await swipe(page, row, 40);
    await expect(page.getByRole("dialog", { name: `Schedule ${title}` })).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "Task", exact: true })).toHaveCount(0);
    await expect(row).toBeVisible();

    await swipe(page, row, 160);
    const sheet = page.getByRole("dialog", { name: `Schedule ${title}` });
    await expect(sheet).toBeVisible();
    await page.screenshot({ path: "test-results/screens/iphone-swipe-schedule.png" });
    await sheet.getByRole("option", { name: /^Tomorrow/ }).click();
    await expect(page.getByRole("status").filter({ hasText: "Moved to Tomorrow" })).toBeVisible();
    await expect(row).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(row).toBeVisible();
    await noErrors(page);
  });

  test("swipe left to delete, with Undo, and the delete sticks once the toast closes", async ({ page }) => {
    const title = uid("Old errand");
    await addToInbox(page, title);
    const row = inboxRow(page, title);

    await swipe(page, row, -160);
    await expect(page.getByRole("status").filter({ hasText: "Task deleted" })).toBeVisible();
    await expect(row).toHaveCount(0);
    await page.screenshot({ path: "test-results/screens/iphone-swipe-delete.png" });
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(row).toBeVisible();

    // Undo window passes, then the task is gone for good.
    await swipe(page, row, -160);
    await expect(row).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Task deleted" })).toHaveCount(0, { timeout: 9000 });
    await page.reload();
    await expect(page.getByRole("button", { name: title, exact: true })).toHaveCount(0);
    await noErrors(page);
  });

  test("the checkbox still completes and a tap still opens details", async ({ page }) => {
    const title = uid("Water the plants");
    await addToInbox(page, title);
    await page.getByRole("button", { name: title, exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Task", exact: true })).toBeVisible();
    await page.getByRole("dialog", { name: "Task", exact: true }).getByRole("button", { name: "Close task" }).click();
    await page.getByRole("checkbox", { name: `Mark ${title} complete` }).check();
    await expect(page.getByText("Task completed")).toBeVisible();
    await noErrors(page);
  });
});
