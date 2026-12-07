import { expect, test, type Locator, type Page } from "@playwright/test";
import { localToday, mondayOf, rest, shiftDays, uid } from "./helpers";

// Weekly Review step 10: plan next week on the shared calendar. Drag an area chip onto the calendar to make a
// slot, drag pile tasks into the slot or onto a time, and drag them back to the pile. iPhone: hold, then drag.
const nextMon = () => shiftDays(mondayOf(localToday()), 7);
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const pileTask = (page: Page, title: string) => page.locator(`[data-pile] [data-pile-task]`).filter({ hasText: title });
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);
const HOUR_PX = 64;

async function setup(page: Page) {
  const call = await rest(page.context());
  // Earlier specs leave unscheduled work in the pile; park it so this spec's tasks are easy to find.
  await call("items?done_at=is.null&due_date=is.null", { someday: true }, "PATCH");
  const [family] = await call<{ id: string }>("areas?name=eq.Family&select=id");
  const a = uid("Lights on the house");
  const b = uid("Mail team gifts");
  await call("items", { title: a, area_id: family.id, est_min: 30 });
  await call("items", { title: b, area_id: family.id, est_min: 45 });
  await page.goto("/review");
  await page.getByRole("button", { name: /Chunk & Calendar/ }).click();
  await expect(pileTask(page, a)).toBeVisible();
  return { a, b, call };
}

/** The point on a day column at a time of day, after scrolling the calendar so that time is in view. */
async function spot(page: Page, date: string, hour: number) {
  const col = page.locator(`[data-day="${date}"]`).first();
  await col.evaluate((el, top) => {
    const box = el.closest(".overflow-y-auto") as HTMLElement;
    box.scrollTop = top;
  }, (hour - 2) * HOUR_PX);
  const box = (await col.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + hour * HOUR_PX + 8 };
}

async function mouseDrag(page: Page, from: Locator, to: (() => Promise<{ x: number; y: number }>) | Locator, shot?: string) {
  await from.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 3 });
  const p = typeof to === "function" ? await to() : await to.boundingBox().then((b) => ({ x: b!.x + b!.width / 2, y: b!.y + Math.min(b!.height / 2, 40) }));
  await page.mouse.move(p.x, p.y, { steps: 8 });
  if (shot) await page.screenshot({ path: `test-results/screens/${shot}` });
  await page.mouse.up();
}

test.describe("Mac: plan the week by drag", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "mac", "Mouse drag is the Mac interaction"));

  test("area chip makes a slot, tasks go into the slot or a time, and back to the pile", async ({ page }) => {
    const { a, b } = await setup(page);
    const tue = shiftDays(nextMon(), 1);
    const wed = shiftDays(nextMon(), 2);
    // Week view, with the step list shrunk to numbers.
    await expect(page.locator("[data-day]")).toHaveCount(7);
    await expect(page.locator(`[data-day="${nextMon()}"]`)).toBeVisible();

    // An area chip dropped at 10 AM Tuesday makes a 1-hour slot named after the area.
    await mouseDrag(page, page.locator('[data-slot-chip="Family"]'), () => spot(page, tue, 10), "mac-plan-1-chip.png");
    await expect(toast(page, /Family slot: Tue 10am – 11am/)).toBeVisible();
    const slot = page.locator(`[data-day="${tue}"] [data-block]`).filter({ hasText: "Family" });
    await expect(slot).toHaveAttribute("data-booked", "0h/1h");
    await expect(page.locator("[data-week-load]")).toContainText("1hSlots");

    // A pile task dropped on the slot joins it, and the slot shows how full it is.
    await mouseDrag(page, pileTask(page, a), slot, "mac-plan-2-into-slot.png");
    await expect(toast(page, "Added to Family")).toBeVisible();
    await expect(slot).toHaveAttribute("data-booked", "0.5h/1h");
    await expect(slot).toContainText(a);
    await expect(pileTask(page, a)).toHaveCount(0);

    // Dropped on an empty time it becomes a timed task, like on the main calendar.
    await mouseDrag(page, pileTask(page, b), () => spot(page, wed, 14), "mac-plan-3-to-time.png");
    await expect(toast(page, /Scheduled for .* at 2pm/)).toBeVisible();
    const chip = page.locator(`[data-day="${wed}"] [data-task-chip]`).filter({ hasText: b });
    await expect(chip).toBeVisible();
    await expect(pileTask(page, b)).toHaveCount(0);

    // Dragged back, it returns to the pile.
    await mouseDrag(page, chip, page.locator("[data-pile]"), "mac-plan-4-back-to-pile.png");
    await expect(toast(page, "Moved back to the pile")).toBeVisible();
    await expect(pileTask(page, b)).toBeVisible();
    await page.screenshot({ path: "test-results/screens/mac-plan-5-week.png" });

    // Step 11 shows the same week, read-only list gone.
    await page.getByRole("button", { name: /Full Week & Launch/ }).click();
    await expect(page.locator(`[data-day="${tue}"] [data-block]`).filter({ hasText: "Family" })).toBeVisible();
    await expect(page.locator("[data-pile]")).toHaveCount(0);
    await noErrors(page);
  });
});

/** A real touch long press, then a drag (Chromium touch events). */
async function holdAndDrag(page: Page, from: Locator, to: { x: number; y: number }, shot?: string) {
  const a = (await from.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...start, id: 1 }] });
  await page.waitForTimeout(650);
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove", touchPoints: [{ x: start.x + ((to.x - start.x) * i) / 10, y: start.y + ((to.y - start.y) * i) / 10, id: 1 }],
    });
  }
  if (shot) await page.screenshot({ path: `test-results/screens/${shot}` });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test.describe("iPhone: hold and drag to plan the week", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "iphone", "Hold and drag is the iPhone interaction"));

  test("hold a chip to make a slot, hold a task to drop it in", async ({ page }) => {
    const { a } = await setup(page);
    const mon = nextMon();
    // One day on the time grid (not the agenda), starting next Monday.
    await expect(page.locator("[data-day]")).toHaveCount(1);
    await expect(page.locator(`[data-day="${mon}"]`)).toBeVisible();

    // Bring the calendar's top half into view under the pile, with 9 AM near its top.
    const cal = page.locator("[data-calendar]");
    await cal.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 360));
    await page.locator(`[data-day="${mon}"]`).evaluate((el) => ((el.closest(".overflow-y-auto") as HTMLElement).scrollTop = 9 * 64));
    const col = (await page.locator(`[data-day="${mon}"]`).boundingBox())!;
    const at = (hour: number) => ({ x: col.x + col.width / 2, y: col.y + hour * HOUR_PX + 8 });

    const chipEl = page.locator('[data-slot-chip="Family"]');
    await chipEl.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
    await page.locator(`[data-day="${mon}"]`).evaluate((el) => ((el.closest(".overflow-y-auto") as HTMLElement).scrollTop = 9 * 64));
    const visibleChip = await chipEl.boundingBox();
    test.skip(!visibleChip || visibleChip.y < 0, "chip scrolled away");
    await holdAndDrag(page, chipEl, at(10));
    await expect(toast(page, /Family slot: Mon 10am – 11am/)).toBeVisible();

    const task = pileTask(page, a);
    await task.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
    await page.locator(`[data-day="${mon}"]`).evaluate((el) => ((el.closest(".overflow-y-auto") as HTMLElement).scrollTop = 9 * 64));
    const col2 = (await page.locator(`[data-day="${mon}"]`).boundingBox())!;
    await holdAndDrag(page, task, { x: col2.x + col2.width / 2, y: col2.y + 9 * HOUR_PX + 24 }, "iphone-plan-1-hold-drag.png");
    await expect(toast(page, /Scheduled for .* at 9:15am/)).toBeVisible();
    await expect(page.locator(`[data-day="${mon}"] [data-task-chip]`).filter({ hasText: a })).toBeVisible();
    await page.screenshot({ path: "test-results/screens/iphone-plan-2-done.png" });
    await noErrors(page);
  });
});
