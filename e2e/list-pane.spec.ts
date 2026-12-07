import { expect, test, type Page } from "@playwright/test";
import { localToday, rest, uid } from "./helpers";

// Mac Inbox and Today: the task list can be dragged narrower/wider or tucked away to give the calendar
// the room (like Akiflow). The width and tucked state are remembered on this device, for both pages.
// iPhone is unchanged.

const divider = (page: Page) => page.locator("[data-list-divider]");
const calWidth = (page: Page) => page.locator("[data-calendar]").evaluate((el) => (el as HTMLElement).offsetWidth);
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}.png` });

test.describe("Mac", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "mac", "The split layout is Mac-only"));

  test("drag the divider, tuck the list away, and it is remembered on Today too", async ({ page }) => {
    const title = uid("Pane task");
    await (await rest(page.context()))("items", { title });
    await page.goto("/inbox");
    await page.evaluate(() => localStorage.removeItem("helm:list-pane"));
    await page.reload();
    await expect(page.getByText(title)).toBeVisible();
    await expect(divider(page)).toBeVisible();
    await shot(page, "mac-list-pane-1-default");
    const startCal = await calWidth(page);

    // Drag the divider right: list wider, calendar narrower.
    const box = (await divider(page).boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, y, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => calWidth(page)).toBeLessThan(startCal - 80);
    await shot(page, "mac-list-pane-2-wider");

    // Tuck it away: the calendar takes the whole width, the list is out of sight.
    await page.getByRole("button", { name: "Hide task list" }).click();
    await expect(page.getByText(title)).toBeHidden();
    await expect.poll(() => calWidth(page)).toBeGreaterThan(startCal + 300);
    await page.waitForTimeout(250);
    await shot(page, "mac-list-pane-3-hidden");

    // Remembered: Today opens tucked away too, and the chevron brings the list back.
    await page.goto("/actions");
    await expect(page.getByRole("button", { name: "Show task list" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Overdue|Today|Tasks/ }).first()).toBeHidden();
    await shot(page, "mac-list-pane-4-today-hidden");
    await page.getByRole("button", { name: "Show task list" }).click();
    await expect(page.getByRole("button", { name: "Hide task list" })).toBeVisible();
    await page.waitForTimeout(250);
    await shot(page, "mac-list-pane-5-today-shown");

    // Dragging far left also tucks it away; arrow keys bring it back.
    const b2 = (await divider(page).boundingBox())!;
    await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2);
    await page.mouse.down();
    await page.mouse.move(b2.x - 600, b2.y + b2.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByRole("button", { name: "Show task list" })).toBeVisible();
    await divider(page).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("button", { name: "Hide task list" })).toBeVisible();
  });

  test("a task opened from the calendar still shows while the list is tucked away", async ({ page }) => {
    const title = uid("Timed task");
    await (await rest(page.context()))("items", { title, due_date: localToday(), due_time: "10:00:00", est_min: 30 });
    await page.goto("/inbox");
    // Wait for the pane to read and re-save its setting first, or that save can overwrite ours before the reload.
    await expect(page.getByRole("button", { name: /^(Show|Hide) task list$/ })).toBeVisible();
    await page.evaluate(() => localStorage.setItem("helm:list-pane", JSON.stringify({ width: 520, collapsed: true })));
    await page.reload();
    await expect(page.getByRole("button", { name: "Show task list" })).toBeVisible();
    await page.locator("[data-calendar] .overflow-y-auto").first().evaluate((el) => { el.scrollTop = 9 * 64; });
    await page.locator("[data-calendar]").getByText(title).click();
    await expect(page.getByRole("dialog", { name: "Task", exact: true })).toBeVisible();
    await page.evaluate(() => localStorage.removeItem("helm:list-pane"));
  });
});

test.describe("iPhone", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "iphone", "iPhone keeps its own layout"));

  test("no divider or chevron on iPhone", async ({ page }) => {
    await page.goto("/inbox");
    await expect(page.getByRole("heading", { name: "Inbox" }).first()).toBeVisible();
    await expect(divider(page)).toHaveCount(0);
    await page.goto("/actions");
    await expect(divider(page)).toHaveCount(0);
  });
});
