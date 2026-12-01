import { expect, test, type Page } from "@playwright/test";
import { localToday, shiftDays } from "./helpers";

// The 1/3/5-day calendar moves with a sideways gesture, not only the ‹ › arrows: a trackpad swipe or
// Shift + wheel on a Mac, a finger swipe on iPhone. A short swipe moves one day, a long one several.
// Vertical scrolling still scrolls the hours.

const firstDay = (page: Page) => page.locator("[data-day]").first();
const longDay = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

test.describe("Mac: trackpad and wheel", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "mac", "Trackpad gestures are the Mac interaction"));

  test("a sideways swipe on the Inbox calendar steps one day; vertical scroll still scrolls hours", async ({ page }, info) => {
    const t = localToday();
    await page.goto("/inbox");
    const cal = page.getByRole("region", { name: "Calendar" });
    await expect(firstDay(page)).toHaveAttribute("data-day", t);
    await cal.locator("[data-day]").first().hover();

    // One gesture (a burst of small sideways deltas, like a trackpad) moves exactly one day.
    for (const dx of [8, 16, 24, 30, 22, 12, 6, 3, 1]) await page.mouse.wheel(dx, 0);
    await expect(firstDay(page)).toHaveAttribute("data-day", shiftDays(t, 1));
    await page.screenshot({ path: `test-results/screens/${info.project.name}-calendar-swiped.png` });

    // A long swipe with momentum moves several days, one column of travel per day.
    await page.waitForTimeout(300);
    for (const dx of [20, 40, 60, 70, 70, 60, 50, 40, 30, 22, 16, 12, 8, 5, 3, 2, 1]) await page.mouse.wheel(dx, 0);
    const colPx = await firstDay(page).evaluate((el) => (el as HTMLElement).offsetWidth);
    const far = 1 + Math.floor((509 - Math.min(60, colPx / 2)) / colPx);
    expect(far).toBeGreaterThan(1);
    await expect(firstDay(page)).toHaveAttribute("data-day", shiftDays(t, 1 + far));
    await cal.getByRole("button", { name: "Jump to today" }).click();
    await cal.getByRole("button", { name: "Next day" }).click();
    await expect(firstDay(page)).toHaveAttribute("data-day", shiftDays(t, 1));
    await firstDay(page).hover();

    // After a pause, a swipe the other way goes back a day.
    await page.waitForTimeout(300);
    for (const dx of [-10, -25, -30, -8, -2]) await page.mouse.wheel(dx, 0);
    await expect(firstDay(page)).toHaveAttribute("data-day", t);

    // Vertical scrolling scrolls the hours and leaves the days alone.
    await page.waitForTimeout(300);
    const scroller = cal.locator(".overflow-y-auto").first();
    const before = await scroller.evaluate((el) => el.scrollTop);
    await page.mouse.wheel(4, 200);
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
    await expect(firstDay(page)).toHaveAttribute("data-day", t);

    // Shift + mouse wheel steps too.
    await page.waitForTimeout(300);
    await page.keyboard.down("Shift");
    await page.mouse.wheel(0, 100);
    await page.keyboard.up("Shift");
    await expect(firstDay(page)).toHaveAttribute("data-day", shiftDays(t, 1));

    // The arrows still work alongside.
    await cal.getByRole("button", { name: "Previous day" }).click();
    await expect(firstDay(page)).toHaveAttribute("data-day", t);
  });

  test("the Today calendar steps with a swipe too", async ({ page }) => {
    const t = localToday();
    await page.goto("/actions");
    await expect(firstDay(page)).toHaveAttribute("data-day", t);
    await firstDay(page).hover();
    for (const dx of [-12, -30, -20, -5]) await page.mouse.wheel(dx, 0);
    await expect(firstDay(page)).toHaveAttribute("data-day", shiftDays(t, -1));
  });
});

test.describe("iPhone: finger swipe", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "iphone", "Finger swipes are the iPhone interaction"));

  /** A finger drag over `ms` milliseconds (slow by default; a short `ms` is a flick). */
  async function swipe(page: Page, fromX: number, toX: number, y: number, dy = 0, ms = 600) {
    const cdp = await page.context().newCDPSession(page);
    const steps = 6;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: fromX, y }] });
    for (let i = 1; i <= steps; i++) {
      await page.waitForTimeout(ms / steps);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: fromX + ((toX - fromX) * i) / steps, y: y + (dy * i) / steps }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }

  test("swiping the Today calendar left and right steps a day", async ({ page }, info) => {
    const t = localToday();
    await page.goto("/actions");
    await page.getByRole("group", { name: "Today view" }).getByRole("button", { name: "Calendar" }).click();
    const cal = page.getByRole("region", { name: "Calendar" });
    await expect(cal.getByRole("heading", { name: longDay(t), level: 3 })).toBeVisible();
    const box = (await cal.boundingBox())!;
    const y = box.y + box.height / 2;

    await swipe(page, box.x + box.width - 40, box.x + 60, y); // finger left: next day
    await expect(cal.getByRole("heading", { name: longDay(shiftDays(t, 1)), level: 3 })).toBeVisible();
    await page.screenshot({ path: `test-results/screens/${info.project.name}-calendar-swiped.png` });

    await swipe(page, box.x + 60, box.x + box.width - 40, y); // finger right: back
    await expect(cal.getByRole("heading", { name: longDay(t), level: 3 })).toBeVisible();

    // A quick flick carries on further, like momentum.
    await swipe(page, box.x + box.width - 40, box.x + 40, y, 0, 60);
    await expect(cal.getByRole("heading", { level: 3 })).not.toHaveText(longDay(shiftDays(t, 1)));
    await expect(cal.getByRole("heading", { level: 3 })).not.toHaveText(longDay(t));
    await cal.getByRole("button", { name: "Jump to today" }).click();
    await expect(cal.getByRole("heading", { name: longDay(t), level: 3 })).toBeVisible();

    // A mostly-vertical drag is a scroll, not a day change.
    await swipe(page, box.x + 150, box.x + 90, y - 100, 160);
    await expect(cal.getByRole("heading", { name: longDay(t), level: 3 })).toBeVisible();
  });
});
