import { expect, test, type Page } from "@playwright/test";
import { localToday, rest, shiftDays, uid } from "./helpers";

// Loom, 2026-12-07: "a lot of these tasks I actually want to move to another day". Select several on Today and
// move them in one go, with one Undo.
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const bar = (page: Page) => page.getByRole("toolbar", { name: "Move selected tasks" });
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

test.beforeEach(async ({ context }) => {
  const call = await rest(context);
  await call(`items?picked_for=eq.${localToday()}`, { picked_for: null, pick_rank: null }, "PATCH");
  await call(`items?done_at=is.null&due_date=lte.${localToday()}`, { due_date: shiftDays(localToday(), 30), block_id: null }, "PATCH");
});

test("select several tasks on Today and move them to tomorrow, undo, then to a picked day", async ({ page, context }, info) => {
  const call = await rest(context);
  const [a, b, c] = [uid("GEO tool update"), uid("Edit AI visibility tool video"), uid("Hockey game with the Cates")];
  for (const title of [a, b, c]) await call("items", { title, due_date: localToday() });
  await page.goto("/actions");
  await expect(page.getByRole("button", { name: c, exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: `Select ${a}` }).check();
  await page.getByRole("checkbox", { name: `Select ${b}` }).check();
  await expect(bar(page)).toContainText("2 selected");
  await page.screenshot({ path: `test-results/screens/${info.project.name}-move-several-1-selected.png` });

  await bar(page).getByRole("button", { name: "Tomorrow" }).click();
  await expect(toast(page, "Moved 2 to Tomorrow")).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: a, exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: c, exact: true })).toBeVisible();
  const due = async (title: string) => (await call<{ due_date: string }>(`items?title=eq.${encodeURIComponent(title)}&select=due_date`))[0].due_date;
  expect(await due(a)).toBe(shiftDays(localToday(), 1));
  expect(await due(b)).toBe(shiftDays(localToday(), 1));

  // One Undo brings both back.
  await toast(page, "Moved 2 to Tomorrow").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: a, exact: true })).toBeVisible();
  await expect.poll(() => due(b)).toBe(localToday());

  // Select all, then pick a day from the picker.
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await bar(page).getByRole("button", { name: "All" }).click();
  await expect(bar(page)).toContainText("3 selected");
  await bar(page).getByRole("button", { name: "Pick a day…" }).click();
  await expect(page.getByRole("dialog", { name: "Move selected tasks to" })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-move-several-2-pick.png` });
  await page.getByRole("dialog", { name: "Move selected tasks to" }).getByRole("option", { name: /Next week/ }).click();
  await expect(toast(page, /Moved 3 to/)).toBeVisible();
  for (const title of [a, b, c]) expect(await due(title)).not.toBe(localToday());
  await expect(page.getByText("No tasks planned for today.")).toBeVisible();
  await noErrors(page);
});
