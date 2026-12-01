import { expect, test, type Locator, type Page } from "@playwright/test";

// Moving tasks: drag and drop on a Mac (calendar, Inbox, Today, areas), the row menu as the keyboard
// alternative, and swipe to schedule or delete on iPhone. Every move and delete offers Undo.
const uid = (p: string) => `${p} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);
const HOUR_PX = 64;

async function addToInbox(page: Page, title: string) {
  await page.goto("/inbox");
  await page.getByRole("button", { name: "Quick Capture", exact: true }).click();
  const capture = page.getByRole("dialog", { name: "Quick Capture" });
  await capture.getByRole("textbox", { name: "Task text" }).fill(title);
  await capture.getByRole("button", { name: "Save to Inbox" }).click();
  await expect(capture).toHaveCount(0);
  await expect(inboxRow(page, title)).toBeVisible();
}

const inboxList = (page: Page) => page.locator('[aria-label="Inbox tasks"]');
const inboxRow = (page: Page, title: string) =>
  inboxList(page).getByRole("listitem").filter({ has: page.getByRole("button", { name: title, exact: true }) });
const localToday = (page: Page) => page.evaluate(() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
});

test.describe("Mac: drag and drop", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "mac", "Dragging is the Mac interaction"));

  test("drag an Inbox task onto the calendar, undo it, then drag it back to the Inbox", async ({ page }) => {
    const title = uid("Draft the newsletter");
    await addToInbox(page, title);
    const day = page.locator(`[data-day="${await localToday(page)}"]`);

    // Drop at 10:00 on today's column (each hour is 64px; snapped to 15 minutes).
    await inboxRow(page, title).dragTo(day, { targetPosition: { x: 40, y: 10 * HOUR_PX + 6 } });
    await expect(page.getByRole("status").filter({ hasText: /Scheduled for .* at 10am/ })).toBeVisible();
    await expect(inboxRow(page, title)).toHaveCount(0);
    const chip = day.getByRole("button", { name: new RegExp(title) });
    await expect(chip).toContainText("10am");
    await page.screenshot({ path: "test-results/screens/mac-drag-to-calendar.png" });

    // Undo puts it straight back.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(inboxRow(page, title)).toBeVisible();
    await expect(day.getByRole("button", { name: new RegExp(title) })).toHaveCount(0);

    // Schedule at 2:30pm, then move the chip to noon, then drag it back onto the Inbox list.
    await inboxRow(page, title).dragTo(day, { targetPosition: { x: 40, y: 14.5 * HOUR_PX + 4 } });
    await expect(chip).toContainText("2:30pm");
    await chip.dragTo(day, { targetPosition: { x: 40, y: 12 * HOUR_PX + 4 } });
    await expect(chip).toContainText("12pm");
    await chip.dragTo(inboxList(page));
    await expect(page.getByRole("status").filter({ hasText: "Moved to Inbox" })).toBeVisible();
    await expect(inboxRow(page, title)).toBeVisible();
    await expect(chip).toHaveCount(0);

    // A drop is saved, not just shown: still in the Inbox after a reload.
    await page.reload();
    await expect(inboxRow(page, title)).toBeVisible();
    await noErrors(page);
  });

  test("drag onto a Focus Slot, an area and Today in the sidebar", async ({ page }) => {
    const title = uid("Plan the offsite");
    await addToInbox(page, title);
    const sidebar = page.locator("aside");

    await inboxRow(page, title).dragTo(sidebar.getByRole("link", { name: "Faith", exact: true }));
    await expect(page.getByRole("status").filter({ hasText: "Moved to Faith" })).toBeVisible();
    await expect(inboxRow(page, title).getByText("Faith", { exact: true })).toBeVisible();

    // A new Focus Slot at 9am today, then drop the task on it.
    await page.getByRole("button", { name: "+ New Slot" }).click();
    await page.getByPlaceholder("Slot name…").fill("Deep work");
    await page.getByRole("button", { name: "Save Slot" }).click();
    const slot = page.locator("[data-block]").filter({ hasText: "Deep work" }).first();
    await expect(slot).toBeVisible();
    await inboxRow(page, title).dragTo(slot);
    await expect(page.getByRole("status").filter({ hasText: "Added to Deep work" })).toBeVisible();
    await expect(slot).toContainText("1 task");
    await expect(inboxRow(page, title)).toHaveCount(0);

    // From the slot's list on Today, drag it to the Today link: today, any time.
    await page.goto("/actions");
    const todayRow = page.locator("#today-tasks").getByRole("listitem").filter({ hasText: title });
    await expect(todayRow).toBeVisible();
    await todayRow.dragTo(page.locator("aside").getByRole("link", { name: /^Inbox/ }));
    await expect(page.getByRole("status").filter({ hasText: "Moved to Inbox" })).toBeVisible();
    await page.goto("/inbox");
    await inboxRow(page, title).dragTo(page.locator("aside").getByRole("link", { name: /^Today/ }));
    await expect(page.getByRole("status").filter({ hasText: "Moved to Today" })).toBeVisible();
    await page.goto("/actions");
    await expect(page.locator("#today-tasks").getByRole("button", { name: title, exact: true })).toBeVisible();
    await noErrors(page);
  });

  test("the row menu moves and deletes by keyboard, with Undo", async ({ page }) => {
    const title = uid("Renew passport");
    await addToInbox(page, title);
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

    // Show it in All Tasks, where the menu offers Back to Inbox and Delete.
    await page.getByRole("button", { name: "Options" }).click();
    await page.getByRole("button", { name: "All Tasks" }).click();
    await page.getByRole("button", { name: `Move ${title}` }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Task deleted" })).toBeVisible();
    await expect(page.getByRole("button", { name: title, exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();

    await page.getByRole("button", { name: `Move ${title}` }).click();
    await page.getByRole("menuitem", { name: "Back to Inbox" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Moved to Inbox" })).toBeVisible();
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
    await addToInbox(page, title);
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
