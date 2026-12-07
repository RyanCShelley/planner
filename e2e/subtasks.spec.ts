import { expect, test, type Locator, type Page } from "@playwright/test";
import { localToday, rest, shiftDays, uid } from "./helpers";

// Stacking (Loom, 2026-12-07): drop a task on another and it becomes a subtask that rides with the main task,
// so related work fits one slot. Mac: drag. iPhone: hold, then drag. Unstack from the row menu or the task card.
const row = (page: Page, title: string) => page.locator("[data-task-row]").filter({ has: page.getByRole("button", { name: title, exact: true }) });
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);
type Row = { id: string; title: string; parent_id: string | null; due_date: string | null; due_time: string | null; done_at: string | null };

test.beforeEach(async ({ context }) => {
  const call = await rest(context);
  await call(`items?picked_for=eq.${localToday()}`, { picked_for: null, pick_rank: null }, "PATCH");
  // Earlier specs leave open tasks on today; move them on so these rows sit at the top.
  await call(`items?done_at=is.null&due_date=lte.${localToday()}`, { due_date: shiftDays(localToday(), 1), block_id: null, parent_id: null }, "PATCH");
});

async function mouseDrag(page: Page, from: Locator, to: Locator, shot?: string) {
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + 40, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 50, a.y + a.height / 2 + 10, { steps: 3 });
  const b = (await to.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  if (shot) await page.screenshot({ path: `test-results/screens/${shot}` });
  await page.mouse.up();
}

async function touchDrag(page: Page, from: Locator, to: Locator, shot?: string) {
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const at = (x: number, y: number) => [{ x, y, id: 1 }];
  const ax = a.x + 60, ay = a.y + a.height / 2;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(ax, ay) });
  await page.waitForTimeout(650); // hold to pick it up
  const bx = b.x + b.width / 2, by = b.y + b.height / 2;
  for (let i = 1; i <= 8; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(ax + ((bx - ax) * i) / 8, ay + ((by - ay) * i) / 8) });
  }
  if (shot) await page.screenshot({ path: `test-results/screens/${shot}` });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

async function threeTasks(page: Page) {
  const call = await rest(page.context());
  const [main, sub, other] = [uid("GEO tool update"), uid("Edit AI visibility tool video"), uid("Set up ahrefs tracking")];
  await call("items", { title: main, due_date: localToday(), due_time: "14:00", est_min: 30 });
  await call("items", { title: sub, due_date: localToday(), est_min: 45 });
  await call("items", { title: other, due_date: localToday(), est_min: 15 });
  await page.goto("/actions");
  await expect(row(page, other)).toBeVisible();
  return { call, main, sub, other };
}

const get = async (call: Awaited<ReturnType<typeof rest>>, title: string) =>
  (await call<Row>(`items?title=eq.${encodeURIComponent(title)}&select=id,title,parent_id,due_date,due_time,done_at`))[0];

test("Mac: drag a task onto another to stack it; it follows the main task, finishes with it, and unstacks", async ({ page }, info) => {
  test.skip(info.project.name !== "mac", "Mouse drag is the Mac interaction");
  const { call, main, sub, other } = await threeTasks(page);

  await mouseDrag(page, row(page, sub), row(page, main), "mac-stack-1-dragging.png");
  await expect(toast(page, `Stacked under ${main}`)).toBeVisible();
  const m = await get(call, main);
  let s = await get(call, sub);
  expect(s).toMatchObject({ parent_id: m.id, due_date: localToday() });
  expect(s.due_time?.slice(0, 5)).toBe("14:00"); // takes the main task's time

  // Shown indented under the main task, which counts it.
  await expect(row(page, main)).toContainText("1 subtask");
  const rows = page.locator("[data-task-row]");
  const order = await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-task-row")));
  expect(order.indexOf(s.id)).toBe(order.indexOf(m.id) + 1);
  await page.screenshot({ path: "test-results/screens/mac-stack-2-stacked.png" });

  // A second one, then the main task moves to tomorrow and both subtasks go with it.
  await mouseDrag(page, row(page, other), row(page, main));
  await expect(row(page, main)).toContainText("2 subtasks");
  await call(`items?id=eq.${m.id}`, { due_date: shiftDays(localToday(), 1) }, "PATCH");
  s = await get(call, sub);
  expect(s.due_date).toBe(shiftDays(localToday(), 1));
  await call(`items?id=eq.${m.id}`, { due_date: localToday() }, "PATCH");
  await page.reload();
  await expect(row(page, main)).toContainText("2 subtasks");

  // Can't stack under a subtask: the drop falls through to the list and nothing changes.
  const fourth = uid("Loose end");
  await call("items", { title: fourth, due_date: localToday() });
  await page.reload();
  await mouseDrag(page, row(page, fourth), row(page, sub));
  await expect.poll(async () => (await get(call, fourth)).parent_id).toBeNull();

  // Unstack from the row menu: it stays on today, on its own.
  await row(page, other).hover();
  await page.getByRole("button", { name: `Move ${other}` }).click();
  await page.getByRole("menuitem", { name: "Unstack" }).click();
  await expect(toast(page, "Unstacked")).toBeVisible();
  await expect.poll(async () => (await get(call, other)).parent_id).toBeNull();
  await expect(row(page, main)).toContainText("1 subtask");

  // Finishing the main task finishes its subtask; undo reopens both.
  await page.getByRole("checkbox", { name: `Mark ${main} complete` }).click();
  await expect.poll(async () => (await get(call, sub)).done_at).not.toBeNull();
  await call(`rpc/undo_item_completion`, { item_id: m.id });
  await expect.poll(async () => (await get(call, sub)).done_at).toBeNull();
  await noErrors(page);
});

test("iPhone: hold a task and drag it onto another to stack it, then unstack from the task card", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone", "Hold-and-drag is the iPhone interaction");
  const { call, main, sub } = await threeTasks(page);

  await touchDrag(page, row(page, sub), row(page, main), "iphone-stack-1-dragging.png");
  await expect(toast(page, `Stacked under ${main}`)).toBeVisible();
  const m = await get(call, main);
  expect((await get(call, sub)).parent_id).toBe(m.id);
  await expect(row(page, main)).toContainText("1 subtask");
  await page.screenshot({ path: "test-results/screens/iphone-stack-2-stacked.png" });

  // The task card names the main task and can unstack it.
  await page.getByRole("button", { name: sub, exact: true }).click();
  await expect(page.getByText(`Subtask of ${main}`)).toBeVisible();
  await page.screenshot({ path: "test-results/screens/iphone-stack-3-card.png" });
  await page.getByRole("button", { name: "Unstack" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await get(call, sub)).parent_id).toBeNull();
  await noErrors(page);
});
