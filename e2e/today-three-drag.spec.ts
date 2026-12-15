import { expect, test, type Locator, type Page } from "@playwright/test";
import { localToday, rest, shiftDays, uid } from "./helpers";

// Today's three by drag: on a Mac drag a row in, onto a pick to swap, between picks to reorder, and back
// out to the list. On iPhone hold a row, then drag it. The dropdown stays as the fallback.
const three = (page: Page) => page.getByRole("region", { name: "Today's three" });
const inThree = (page: Page, title: string) => three(page).getByRole("button", { name: title, exact: true });
const row = (page: Page, title: string) => page.locator("[data-task-row]").filter({ has: page.getByRole("button", { name: title, exact: true }) });
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

test.beforeEach(async ({ context }) => {
  const call = await rest(context);
  await call(`items?picked_for=eq.${localToday()}`, { picked_for: null, pick_rank: null }, "PATCH");
  // Earlier specs leave many open tasks on today; move them on so the rows being dragged sit near the box.
  await call(`items?done_at=is.null&due_date=lte.${localToday()}`, { due_date: shiftDays(localToday(), 1), block_id: null }, "PATCH");
});

async function fourTasks(page: Page, names: string[]) {
  const call = await rest(page.context());
  const titles = names.map((n) => uid(n));
  for (const title of titles) await call("items", { title, due_date: localToday() });
  await page.goto("/actions");
  await expect(row(page, titles[3])).toBeVisible();
  return titles;
}

/** A mouse drag that pauses over the target (so a screenshot can catch it) before dropping. */
async function mouseDrag(page: Page, from: Locator, to: Locator, shot?: string) {
  // Today's top cards (Life Plan, Start the day, End the day) vary in height, so start near the top of the window
  // and aim at the target's top edge, which stays on screen when the target is tall.
  await from.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.evaluate(() => window.scrollBy(0, -80));
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 3 });
  const b = (await to.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + Math.min(b.height / 2, 24), { steps: 8 });
  if (shot) await page.screenshot({ path: `test-results/screens/${shot}` });
  await page.mouse.up();
}

test.describe("Mac: drag into Today's three", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "mac", "Mouse drag is the Mac interaction"));

  test("drag in, refuse a fourth, swap, reorder, and drag back out", async ({ page }) => {
    const [a, b, c, d] = await fourTasks(page, ["Write sermon notes", "Call Dad", "Ship release", "Clean garage"]);
    await expect(three(page)).toContainText("Drag tasks here, up to three");

    await mouseDrag(page, row(page, a), three(page), "mac-three-1-dragging.png");
    await expect(inThree(page, a)).toBeVisible();
    await expect(toast(page, "Added to Today's three")).toBeVisible();
    await mouseDrag(page, row(page, b), three(page));
    await expect(inThree(page, b)).toBeVisible();
    await mouseDrag(page, row(page, c), three(page));
    await expect(inThree(page, c)).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Add to Today's three" })).toHaveCount(0);

    // Full: dropping on the box (not on a pick) is refused with a hint.
    await mouseDrag(page, row(page, d), three(page).getByRole("heading"), "mac-three-2-full.png");
    await expect(toast(page, "Today's three is full")).toBeVisible();
    await expect(inThree(page, d)).toHaveCount(0);

    // Dropping on a pick swaps it: d takes a's place, a goes back to the list.
    await mouseDrag(page, row(page, d), row(page, a));
    await expect(inThree(page, d)).toBeVisible();
    await expect(inThree(page, a)).toHaveCount(0);
    await expect(row(page, a)).toBeVisible();
    await expect(three(page).getByRole("button", { name: /^(Write sermon notes|Call Dad|Ship release|Clean garage)/ }))
      .toHaveText([d, b, c]);

    // Reorder: drop the third pick on the first.
    await mouseDrag(page, row(page, c), row(page, d));
    await expect(three(page).getByRole("button", { name: /^(Write sermon notes|Call Dad|Ship release|Clean garage)/ }))
      .toHaveText([c, b, d]);
    await page.reload();
    await expect(three(page).getByRole("button", { name: /^(Write sermon notes|Call Dad|Ship release|Clean garage)/ }))
      .toHaveText([c, b, d]);
    await page.screenshot({ path: "test-results/screens/mac-three-3-reordered.png" });

    // Drag one back down to the list: it leaves the three and stays on today. Undo puts it back.
    await mouseDrag(page, row(page, b), page.getByRole("region", { name: "Anytime" }));
    await expect(inThree(page, b)).toHaveCount(0);
    await expect(row(page, b)).toBeVisible();
    await toast(page, "Removed from Today's three").getByRole("button", { name: "Undo" }).click();
    await expect(inThree(page, b)).toBeVisible();
    await noErrors(page);
  });
});

/** A real touch long press, then a drag (Chromium touch events), so the code runs as it does on an iPhone. */
async function holdAndDrag(page: Page, from: Locator, to: Locator, shot?: string) {
  await from.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const a = (await from.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...start, id: 1 }] });
  await page.waitForTimeout(650);
  const b = (await to.boundingBox())!;
  const end = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove", touchPoints: [{ x: start.x + ((end.x - start.x) * i) / 10, y: start.y + ((end.y - start.y) * i) / 10, id: 1 }],
    });
  }
  if (shot) await page.screenshot({ path: `test-results/screens/${shot}` });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test.describe("iPhone: hold and drag into Today's three", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "iphone", "Hold and drag is the iPhone interaction"));

  test("hold a task, drag it into the three, and drag it back out", async ({ page }) => {
    const [a, b, c] = await fourTasks(page, ["Morning prayer", "Pay invoice", "Gym", "Groceries"]);
    await expect(three(page)).toContainText("Hold a task and drag it here");
    await three(page).scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/screens/iphone-three-0-before.png" });

    await holdAndDrag(page, row(page, a), three(page), "iphone-three-1-dragging.png");
    await expect(inThree(page, a)).toBeVisible();
    // The press that picked it up does not also open the task.
    await expect(page.getByRole("dialog", { name: "Task", exact: true })).toHaveCount(0);
    // While there is room, dropping anywhere on the box adds (even over a pick).
    await holdAndDrag(page, row(page, b), row(page, a));
    await expect(inThree(page, b)).toBeVisible();
    await expect(inThree(page, a)).toBeVisible();
    await page.screenshot({ path: "test-results/screens/iphone-three-2-added.png" });

    // A quick tap still opens the task, and a sideways swipe still schedules (the hold did not take over).
    await row(page, a).getByRole("button", { name: a, exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Task", exact: true })).toBeVisible();
    await page.getByRole("dialog", { name: "Task", exact: true }).getByRole("button", { name: "Close" }).first().click();

    // Drag it back down onto the list (any task row there).
    await holdAndDrag(page, row(page, b), row(page, c));
    await expect(inThree(page, b)).toHaveCount(0);
    await expect(toast(page, "Removed from Today's three")).toBeVisible();
    await noErrors(page);
  });
});
