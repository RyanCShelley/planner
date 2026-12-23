import { expect, test, type Page } from "@playwright/test";
import { localToday, rest, shiftDays, tasksOption } from "./helpers";

// Apple Reminders–inspired Tasks (Ryan, 2026-12-23):
// 2x3 smart filter grid (Today, Scheduled, All, Flagged, Urgent, Recurring) +
// My Lists (= Batches, Inbox, Teamwork, Unbatched) + Projects. One clean list at a time.

async function shot(page: Page, project: string, name: string) {
  await page.waitForTimeout(300);
  await page.screenshot({ path: `test-results/screens/tasks-${project}-${name}.png`, fullPage: true });
}

test("Tasks: Apple Reminders smart filters, My Lists (batches), Auto-batch, and Add task", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  const suffix = `${info.project.name}-${Date.now() % 100000}`;
  await call("items?done_at=is.null", { someday: true }, "PATCH");
  await call("rpc/seed_task_batches", {});
  const batches = await call<{ id: string; name: string }>("task_batches?select=id,name&order=sort_order");
  const batch = (name: string) => batches.find((b) => b.name === name)!.id;
  const [growth] = await call<{ id: string }>("areas?name=eq.Fortitude&select=id");
  const [book] = await call<{ id: string }>("projects", { title: `Book: AI Model Drift ${suffix}`, area_id: growth.id });
  const add = (title: string, f: Record<string, unknown> = {}) => call<{ id: string }>("items", { title, ...f });

  const lights = `Lights on the house ${suffix}`;
  const boys = `Put money in boys account ${suffix}`;
  const hockey = `Hockey game with the Cates ${suffix}`;
  const outline = `Outline chapter 1 ${suffix}`;
  const church = `Look into Church Trac ${suffix}`;
  const filters = `Order furnace air filters ${suffix}`;
  const deer = `Deer recognition model ${suffix}`;
  const gameid = `GameID updates ${suffix}`;
  const oneoff = `Return library book ${suffix}`;

  await add(lights, { batch_id: batch("Home & Errands"), due_date: shiftDays(t, -2) });
  await add(boys, { batch_id: batch("Money & Admin"), due_date: t, due_time: "17:30", must: true });
  await add(hockey, { batch_id: batch("Family"), due_date: shiftDays(t, 2), repeat: "weekly" });
  await add(outline, { project_id: book.id, area_id: growth.id, due_date: shiftDays(t, -1) });
  const [churchRow] = await add(church, { due_date: t, due_time: "14:00" });
  const [filtersRow] = await add(filters);
  const [deerRow] = await add(deer);
  const [gameRow] = await add(gameid);
  const [oneoffRow] = await add(oneoff);
  const newBatch = `GameID Development q${Math.random().toString(36).slice(2, 8)}`;

  try {
    await page.goto("/actions");
    const smart = page.getByRole("region", { name: "Smart filters" });
    await expect(smart.getByRole("button", { name: /Today/ })).toContainText("4");
    await expect(smart.getByRole("button", { name: /Scheduled/ })).toContainText("5");
    await expect(smart.getByRole("button", { name: /All/ })).toContainText("9");
    await expect(smart.getByRole("button", { name: /Flagged/ })).toContainText("1");
    await expect(smart.getByRole("button", { name: /Urgent/ })).toContainText("2");
    await expect(smart.getByRole("button", { name: /Recurring/ })).toContainText("1");
    await shot(page, info.project.name, "1-reminders-home");

    // Smart filter: Flagged shows only flagged tasks.
    await tasksOption(page, "Flagged");
    await expect(page.getByRole("region", { name: "Flagged" }).getByRole("button", { name: boys, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: lights, exact: true })).toHaveCount(0);

    // Smart filter: Recurring shows only repeating tasks.
    await tasksOption(page, "Recurring");
    await expect(page.getByRole("region", { name: "Recurring" }).getByRole("button", { name: hockey, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: boys, exact: true })).toHaveCount(0);

    // Smart filter: Urgent shows overdue tasks.
    await tasksOption(page, "Urgent");
    await expect(page.getByRole("region", { name: "Urgent" }).getByRole("button", { name: outline, exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Urgent" }).getByRole("button", { name: lights, exact: true })).toBeVisible();

    // My Lists (= Batches): opening a batch shows only that batch's tasks.
    await tasksOption(page, "Home & Errands");
    await expect(page.getByRole("region", { name: "Home & Errands" }).getByRole("button", { name: lights, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: boys, exact: true })).toHaveCount(0);

    // Unbatched list + Auto-batch drawer.
    await page.route("**/api/ai/batch-assign", (route) =>
      route.fulfill({
        json: {
          suggestions: [
            { taskId: churchRow.id, suggestedBatchId: batch("Money & Admin"), suggestedNewBatch: null, reason: "Church admin" },
            { taskId: filtersRow.id, suggestedBatchId: batch("Home & Errands"), suggestedNewBatch: null, reason: "Household supply" },
            { taskId: deerRow.id, suggestedBatchId: null, suggestedNewBatch: newBatch, reason: "GameID app work" },
            { taskId: gameRow.id, suggestedBatchId: null, suggestedNewBatch: newBatch, reason: "GameID app work" },
            { taskId: oneoffRow.id, suggestedBatchId: null, suggestedNewBatch: null, reason: "One-off errand" },
          ],
        },
      }),
    );
    await tasksOption(page, "Unbatched");
    await page.getByRole("button", { name: "Auto-batch these 5" }).click();
    const drawer = page.getByRole("dialog", { name: "Help me batch" });
    const cluster = drawer.getByRole("region", { name: newBatch });
    await expect(cluster.getByText(deer, { exact: true })).toBeVisible();
    await expect(cluster.getByText(gameid, { exact: true })).toBeVisible();
    await cluster.getByRole("button", { name: `Accept group ${newBatch}` }).click();
    await expect.poll(async () => (await call(`task_batches?name=eq.${encodeURIComponent(newBatch)}&select=id`)).length).toBe(1);
    await drawer.getByRole("button", { name: "Apply all (2)" }).click();
    await expect(drawer).toHaveCount(0);
    await expect.poll(async () => (await call<{ batch_id: string }>(`items?id=eq.${filtersRow.id}&select=batch_id`))[0].batch_id).toBe(batch("Home & Errands"));
    await call(`items?id=in.(${deerRow.id},${gameRow.id},${oneoffRow.id})`, {}, "DELETE");

    // Add task inside a batch list pre-selects that list.
    await tasksOption(page, "Home & Errands");
    await page.getByRole("button", { name: "Add a task", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add task" });
    const newTitle = `Replace furnace filters ${suffix}`;
    await dialog.getByLabel("Task title").fill(newTitle);
    await expect(dialog.getByRole("combobox")).toHaveValue(batch("Home & Errands"));
    await dialog.getByRole("group", { name: "When" }).getByRole("button", { name: "Pick date" }).click();
    const later = new Date(Date.now() + 3 * 86400000).toLocaleDateString("en-CA");
    await dialog.getByLabel("Due date").fill(later);
    await dialog.getByLabel("Remind me at").fill("09:30");
    await dialog.getByRole("button", { name: "Add task", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const added = (await call<{ due_date: string; due_time: string; batch_id: string }>(`items?title=eq.${encodeURIComponent(newTitle)}&select=due_date,due_time,batch_id`))[0];
    expect(added).toEqual({ due_date: later, due_time: "09:30:00", batch_id: batch("Home & Errands") });
  } finally {
    await call(`items?title=like.*${suffix}*`, {}, "DELETE");
    await call(`projects?id=eq.${book.id}`, {}, "DELETE");
    await call(`task_batches?name=eq.${encodeURIComponent(newBatch)}`, {}, "DELETE");
  }
});

// Light mode everywhere: a Mac or iPhone in dark mode still gets light native controls.
test("native controls stay light when the OS is in dark mode", async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/actions?show=today");
  await page.getByRole("button", { name: "Add a task", exact: true }).click();
  const select = page.getByRole("combobox").first();
  await expect(select).toBeVisible();
  const style = await select.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.colorScheme, s.backgroundColor, s.color];
  });
  expect(style[0]).toBe("light");
  expect(style[1]).toBe("rgb(255, 255, 255)");
  expect(style[2]).toBe("rgb(16, 35, 55)");
  expect(await page.locator('meta[name="color-scheme"]').getAttribute("content")).toBe("light");
  await shot(page, info.project.name, "5-dark-os");
});
