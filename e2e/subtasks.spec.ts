import { expect, test, type Page } from "@playwright/test";
import { localToday, rest, shiftDays, uid } from "./helpers";

// Subtasks (Ryan, 2026-12-22): one level under a task. One without a date follows the main task's day; one with its
// own date also shows on Today by itself. Finishing the main task finishes them, and Undo brings them all back.
type Row = { id: string; title: string; parent_id: string | null; due_date: string | null; done_at: string | null; area_id: string | null };

const taskRow = (page: Page, title: string) =>
  page.locator("[data-task-row]").filter({ has: page.getByRole("button", { name: title, exact: true }) });
const card = (page: Page) => page.getByRole("dialog", { name: "Task", exact: true });
const shot = (page: Page, project: string, name: string) => page.screenshot({ path: `test-results/screens/subtasks/${project}-${name}.png` });

test("add subtasks on Tasks, tick one, then finish the task and undo it", async ({ page, context }, info) => {
  const call = await rest(context);
  const main = uid("Plan the Christmas dinner");
  const [one, two] = [uid("Order the ham"), uid("Borrow chairs")];
  const [family] = await call<{ id: string }>("areas?name=eq.Family&select=id");
  const [made] = await call<Row>("items", { title: main, area_id: family.id, due_date: localToday() });
  const subs = () => call<Row>(`items?parent_id=eq.${made.id}&select=id,title,due_date,done_at,area_id&order=created_at`);

  await page.goto("/actions?show=today");
  const before = await page.getByRole("button", { name: /Change what shows$/ }).textContent();
  await taskRow(page, main).getByRole("button", { name: `Move ${main}` }).click();
  await page.getByRole("menuitem", { name: "Add a subtask" }).click();
  const box = page.getByRole("textbox", { name: `New subtask of ${main}` });
  await box.fill(one);
  await box.press("Enter");
  const list = page.getByRole("list", { name: `Subtasks of ${main}` });
  await expect(list.getByText(one, { exact: true })).toBeVisible();
  await expect(box).toHaveValue(""); // Stays open for the next one.
  await box.fill(two);
  await box.press("Enter");
  await expect(list.getByText(two, { exact: true })).toBeVisible();
  // Filed with the main task, undated, and not counted as tasks of their own.
  expect((await subs()).map((s) => [s.title, s.due_date, s.area_id])).toEqual([[one, null, family.id], [two, null, family.id]]);
  await expect(page.getByRole("button", { name: /Change what shows$/ })).toHaveText(before!);
  await expect(page.locator("[data-task-row]").filter({ hasText: one })).toHaveCount(1);

  await list.getByRole("checkbox", { name: `Mark ${one} complete` }).click();
  await expect(list.getByRole("checkbox", { name: `Reopen ${one}` })).toBeChecked();
  await expect(page.getByRole("button", { name: `1 of 2 subtasks done for ${main}` })).toBeVisible();
  await shot(page, info.project.name, "1-tasks");

  // Finishing the task finishes what's left under it; Undo reopens only that.
  await page.getByRole("checkbox", { name: `Mark ${main} complete` }).click();
  await expect(taskRow(page, main)).toHaveCount(0);
  await expect.poll(async () => (await subs()).filter((s) => s.done_at).length).toBe(2);
  expect(await call(`item_completions?item_id=eq.${(await subs())[1].id}&select=id`)).toHaveLength(0); // One win, not two.
  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect(taskRow(page, main)).toHaveCount(1);
  await expect.poll(async () => (await subs()).map((s) => !!s.done_at)).toEqual([true, false]);
});

test("a subtask with its own date shows on Today by itself", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  const main = uid("Refinish the deck");
  const [dated, plain] = [uid("Buy the stain"), uid("Sand the boards")];
  const [made] = await call<Row>("items", { title: main, due_date: shiftDays(t, 5) });
  await call("items", [{ title: dated, parent_id: made.id, due_date: t }, { title: plain, parent_id: made.id, due_date: null }]);

  await page.goto("/helm");
  const personal = page.getByRole("region", { name: "Personal" });
  await expect(personal.getByText(dated, { exact: true })).toBeVisible();
  await expect(personal.getByText(`Part of ${main}`)).toBeVisible();
  await expect(personal.getByText(plain, { exact: true })).toHaveCount(0);
  await shot(page, info.project.name, "2-today");

  // Same on Tasks: alone when only today shows, under its task when everything does.
  await page.goto("/actions?show=today");
  await expect(taskRow(page, dated).getByText(`Part of ${main}`)).toBeVisible();
  await page.goto("/actions?show=all");
  await expect(taskRow(page, main)).toBeVisible();
  await expect(taskRow(page, dated)).toHaveCount(0);
  await page.getByRole("button", { name: `0 of 2 subtasks done for ${main}` }).click();
  await expect(page.getByRole("list", { name: `Subtasks of ${main}` }).getByText(dated, { exact: true })).toBeVisible();

  // On the main task's own day the subtasks sit under it, not beside it.
  await call(`items?id=eq.${made.id}`, { due_date: t }, "PATCH");
  await page.goto("/helm");
  const under = personal.getByRole("list", { name: `Subtasks of ${main}` });
  await expect(under.getByText(dated, { exact: true })).toBeVisible(); // Due today, so already unfolded.
  await expect(under.getByText(plain, { exact: true })).toBeVisible();
  await expect(personal.getByText(dated, { exact: true })).toHaveCount(1);
});

test("subtasks in the task card: add, open, give a day, make its own task and put it back", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  const main = uid("Get the truck ready");
  const sub = uid("Check the tires");
  const [made] = await call<Row>("items", { title: main, due_date: t });
  const row = async () => (await call<Row>(`items?title=eq.${encodeURIComponent(sub)}&select=id,parent_id,due_date`))[0];

  await page.goto("/actions?show=today");
  await page.getByRole("button", { name: main, exact: true }).click();
  await card(page).getByRole("button", { name: "Add a subtask" }).click();
  const box = card(page).getByRole("textbox", { name: `New subtask of ${main}` });
  await box.fill(sub);
  await box.press("Enter"); // Adds it, without saving and closing the card.
  await expect(card(page).getByText("Subtasks · 0 of 1 done")).toBeVisible();
  await shot(page, info.project.name, "3-card");

  // Its own card: no area, batch or project (those come from the main task), and a way back.
  await card(page).getByRole("list", { name: `Subtasks of ${main}` }).getByRole("button", { name: sub }).click();
  await expect(card(page).getByRole("textbox", { name: "Title" })).toHaveValue(sub);
  await expect(card(page).getByRole("button", { name: `Subtask of ${main}` })).toBeVisible();
  await expect(card(page).getByRole("button", { name: /^Area/ })).toHaveCount(0);
  await card(page).getByRole("button", { name: "Plan: same day as main task" }).click();
  await card(page).getByRole("option", { name: /^Tomorrow/ }).click();
  await shot(page, info.project.name, "4-subtask-card");
  await card(page).getByRole("button", { name: `Subtask of ${main}` }).click(); // Saves on the way back.
  await expect(card(page).getByRole("textbox", { name: "Title" })).toHaveValue(main);
  expect(await row()).toMatchObject({ parent_id: made.id, due_date: shiftDays(t, 1) });

  // Out on its own, keeping its day; Undo puts it back.
  await card(page).getByRole("list", { name: `Subtasks of ${main}` }).getByRole("button", { name: sub }).click();
  await expect(card(page).getByRole("textbox", { name: "Title" })).toHaveValue(sub);
  await card(page).getByRole("button", { name: "More actions" }).click();
  await card(page).getByRole("button", { name: "Make it its own task" }).click();
  await expect(card(page)).toHaveCount(0);
  expect(await row()).toMatchObject({ parent_id: null, due_date: shiftDays(t, 1) });
  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect.poll(async () => (await row()).parent_id).toBe(made.id);

  // And a task that already exists can go under another one.
  const loose = uid("Fill the washer fluid");
  const [other] = await call<Row>("items", { title: loose, due_date: t });
  await page.goto("/actions?show=today");
  await page.getByRole("button", { name: loose, exact: true }).click();
  await card(page).getByRole("button", { name: "More actions" }).click();
  await card(page).getByRole("button", { name: "Make it a subtask of…" }).click();
  await card(page).getByRole("searchbox", { name: "Make it a subtask of" }).fill(main);
  await card(page).getByRole("list", { name: "Open tasks" }).getByRole("button", { name: main }).click();
  await expect.poll(async () => (await call<Row>(`items?id=eq.${other.id}&select=parent_id`))[0].parent_id).toBe(made.id);
});

test.afterEach(async ({ context }) => {
  const call = await rest(context);
  for (const start of ["Plan the Christmas dinner", "Refinish the deck", "Get the truck ready"]) await call(`items?title=like.${encodeURIComponent(`${start}*`)}`, {}, "DELETE");
  for (const start of ["Check the tires", "Fill the washer fluid"]) await call(`items?title=like.${encodeURIComponent(`${start}*`)}`, {}, "DELETE");
});
