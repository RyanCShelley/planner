import { expect, test, type Page } from "@playwright/test";
import { localToday, rest, shiftDays, tasksOption } from "./helpers";

// Tasks (Ryan's design, 2026-12-22): grouped by his areas, General last, one tag per task. Batches (2026-12-16) for
// loose personal tasks stay behind the count pill, with Help me batch, New batch and grouping by batch and project.
test("Tasks: areas, tags, grouping by batch, Help me batch, add task", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  const mobile = info.project.name === "iphone";
  const suffix = `${info.project.name}-${Date.now() % 100000}`;
  await call("items?done_at=is.null", { someday: true }, "PATCH"); // other specs' open tasks out of the way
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
  await add(lights, { batch_id: batch("Home & Errands"), due_date: shiftDays(t, -2) });
  await add(boys, { batch_id: batch("Money & Admin"), due_date: t, due_time: "17:30" });
  await add(hockey, { batch_id: batch("Family"), due_date: t });
  await add(outline, { project_id: book.id, area_id: growth.id, due_date: shiftDays(t, -1) });
  const [churchRow] = await add(church, { due_date: t, due_time: "14:00" });
  const [filtersRow] = await add(filters);
  const deer = `Deer recognition model ${suffix}`;
  const gameid = `GameID updates ${suffix}`;
  const oneoff = `Return library book ${suffix}`;
  const [deerRow] = await add(deer);
  const [gameRow] = await add(gameid);
  const [oneoffRow] = await add(oneoff);
  // Its own tag, not the run suffix: the Add task hint scores words shared with batch names.
  const newBatch = `GameID Development q${Math.random().toString(36).slice(2, 8)}`;

  try {
    // Everything open, by area: the project's task under its area, the rest under General, which comes last.
    await page.goto("/actions");
    const pill = (n: number) => page.getByRole("button", { name: `${n} tasks. Change what shows` });
    await expect(pill(9)).toBeVisible();
    await expect(page.getByRole("region", { name: "Fortitude", exact: true }).getByRole("button", { name: outline, exact: true })).toBeVisible();
    const general = page.getByRole("region", { name: "General", exact: true });
    await expect(general.getByRole("button", { name: filters, exact: true })).toBeVisible();
    const names = await page.locator("main section[aria-label]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
    expect(names).toEqual(["Fortitude", "General"]);
    await expect(page.getByText("2 are late and 3 are due today.")).toBeVisible();
    // The tag: project or batch, else the time. A batched task keeps its time beside the date.
    const row = (title: string) => page.locator("[data-task-row]").filter({ has: page.getByRole("button", { name: title, exact: true }) });
    await expect(row(outline).getByText(`Book: AI Model Drift ${suffix}`, { exact: true })).toBeVisible();
    await expect(row(outline).getByText("Late · Yesterday")).toBeVisible();
    await expect(row(lights).getByText("Home & Errands", { exact: true })).toBeVisible();
    await expect(row(boys).getByText("Money & Admin", { exact: true })).toBeVisible();
    await expect(row(boys).getByText("Today at 5:30pm")).toBeVisible();
    await expect(row(church).getByText("2pm", { exact: true })).toBeVisible();
    await shot(page, info.project.name, "1-by-area");

    // Narrowed to today (late included); Show all widens it again.
    await tasksOption(page, "Today");
    await expect(pill(5)).toBeVisible();
    await expect(page.getByText("Showing what's due today or late.")).toBeVisible();
    await expect(page.getByText(filters, { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Show all" }).click();
    await expect(page.getByText(filters, { exact: true })).toBeVisible();

    // Grouped by batch, then project, then Unbatched with Auto-batch.
    await tasksOption(page, "Batch and project");
    await expect(page.getByRole("region", { name: "Home & Errands" }).getByText(lights, { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Family" }).getByText(hockey, { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: `Book: AI Model Drift ${suffix}` }).getByText(outline, { exact: true })).toBeVisible();
    const loose = page.getByRole("region", { name: "Unbatched" });
    await expect(loose.getByText(church, { exact: true })).toBeVisible();
    await expect(loose.getByRole("button", { name: "Auto-batch these 5" })).toBeVisible();
    await shot(page, info.project.name, "2-by-batch");

    if (!mobile) {
      await page.getByRole("searchbox", { name: "Search tasks" }).fill("Hockey game");
      await expect(page.getByText(hockey, { exact: true })).toBeVisible();
      await expect(page.getByText(lights, { exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "Clear search" }).click();
    }

    // Help me batch: Helm groups by shared context. Existing batch only when it fits, a NEW batch for a cluster
    // (GameID), a one-off left unbatched. The drawer shows groups under batch headers; nothing saves until Accept.
    await page.route("**/api/ai/batch-assign", (route) => route.fulfill({ json: { suggestions: [
      { taskId: churchRow.id, suggestedBatchId: batch("Money & Admin"), suggestedNewBatch: null, reason: "Church admin" },
      { taskId: filtersRow.id, suggestedBatchId: batch("Home & Errands"), suggestedNewBatch: null, reason: "Household supply" },
      { taskId: deerRow.id, suggestedBatchId: null, suggestedNewBatch: newBatch, reason: "GameID app work" },
      { taskId: gameRow.id, suggestedBatchId: null, suggestedNewBatch: newBatch, reason: "GameID app work" },
      { taskId: oneoffRow.id, suggestedBatchId: null, suggestedNewBatch: null, reason: "One-off errand" },
    ] } }));
    await tasksOption(page, /^Help me batch/);
    const drawer = page.getByRole("dialog", { name: "Help me batch" });
    const cluster = drawer.getByRole("region", { name: newBatch });
    await expect(cluster.getByText("New", { exact: true })).toBeVisible();
    await expect(cluster.getByText(deer, { exact: true })).toBeVisible();
    await expect(cluster.getByText(gameid, { exact: true })).toBeVisible();
    await expect(drawer.getByRole("region", { name: "Unbatched" }).getByText(oneoff, { exact: true })).toBeVisible();
    // Advisory: no batch row exists yet.
    expect(await call(`task_batches?name=eq.${encodeURIComponent(newBatch)}&select=id`)).toHaveLength(0);
    // Changing a pick moves the task to that group live.
    await drawer.getByRole("combobox", { name: `Batch for ${church}` }).selectOption({ label: "Family (Husband · Father)" });
    await expect(drawer.getByRole("region", { name: "Family" }).getByText(church, { exact: true })).toBeVisible();
    await shot(page, info.project.name, "3-help-me-batch");
    // Accept the new group: the batch is created once and both tasks join it.
    await cluster.getByRole("button", { name: `Accept group ${newBatch}` }).click();
    await expect.poll(async () => (await call(`task_batches?name=eq.${encodeURIComponent(newBatch)}&select=id`)).length).toBe(1);
    const [made] = await call<{ id: string }>(`task_batches?name=eq.${encodeURIComponent(newBatch)}&select=id`);
    await expect.poll(async () => (await call<{ batch_id: string }>(`items?id=in.(${deerRow.id},${gameRow.id})&select=batch_id`)).map((r) => r.batch_id)).toEqual([made.id, made.id]);
    await drawer.getByRole("button", { name: "Apply all (2)" }).click();
    await expect(drawer).toHaveCount(0);
    await expect.poll(async () => (await call<{ batch_id: string }>(`items?id=eq.${churchRow.id}&select=batch_id`))[0].batch_id).toBe(batch("Family"));
    await expect.poll(async () => (await call<{ batch_id: string }>(`items?id=eq.${filtersRow.id}&select=batch_id`))[0].batch_id).toBe(batch("Home & Errands"));
    expect((await call<{ batch_id: string | null }>(`items?id=eq.${oneoffRow.id}&select=batch_id`))[0].batch_id).toBeNull();
    // The new batch shows on the Tasks page under its own header.
    await expect(page.getByRole("region", { name: newBatch })).toBeVisible();
    // Out of the way of the Add task hint below (it matches on shared words, and these share the run suffix).
    await call(`items?id=in.(${deerRow.id},${gameRow.id},${oneoffRow.id})`, {}, "DELETE");

    // Add task: Helm hints the batch from where similar tasks sit.
    await page.getByRole("button", { name: "Add a task", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add task" });
    const newTitle = `Replace furnace filters ${suffix}`;
    await dialog.getByLabel("Task title").fill(newTitle);
    await expect(dialog.getByText("Helm suggests:")).toBeVisible();
    await dialog.getByRole("button", { name: "Use" }).click();
    await expect(dialog.getByRole("combobox")).toHaveValue(batch("Home & Errands"));
    // A specific date plus a reminder time (the push reminder fires at date + time).
    await dialog.getByRole("group", { name: "When" }).getByRole("button", { name: "Pick date" }).click();
    const later = new Date(Date.now() + 3 * 86400000).toLocaleDateString("en-CA");
    await dialog.getByLabel("Due date").fill(later);
    await dialog.getByLabel("Remind me at").fill("09:30");
    await shot(page, info.project.name, "4-add-task");
    await dialog.getByRole("button", { name: "Add task", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => (await call<{ batch_id: string }>(`items?title=eq.${encodeURIComponent(newTitle)}&select=batch_id`))[0]?.batch_id).toBe(batch("Home & Errands"));
    const added = (await call<{ due_date: string; due_time: string }>(`items?title=eq.${encodeURIComponent(newTitle)}&select=due_date,due_time`))[0];
    expect(added).toEqual({ due_date: later, due_time: "09:30:00" });
  } finally {
    await call(`items?title=like.*${suffix}*`, {}, "DELETE");
    await call(`projects?id=eq.${book.id}`, {}, "DELETE");
    await call(`task_batches?name=eq.${encodeURIComponent(newBatch)}`, {}, "DELETE");
  }
});

// Light mode everywhere: a Mac or iPhone in dark mode still gets light native controls.
test("native controls stay light when the OS is in dark mode", async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/actions");
  await page.getByRole("button", { name: "Add a task", exact: true }).click();
  const select = page.getByRole("combobox").first();
  await expect(select).toBeVisible();
  const style = await select.evaluate((el) => { const s = getComputedStyle(el); return [s.colorScheme, s.backgroundColor, s.color]; });
  expect(style[0]).toBe("light");
  expect(style[1]).toBe("rgb(255, 255, 255)");
  expect(style[2]).toBe("rgb(16, 35, 55)");
  expect(await page.locator('meta[name="color-scheme"]').getAttribute("content")).toBe("light");
  await shot(page, info.project.name, "5-dark-os");
});

async function shot(page: Page, project: string, name: string) {
  await page.waitForTimeout(300);
  await page.screenshot({ path: `test-results/screens/tasks-${project}-${name}.png`, fullPage: true });
}

// Ryan (Dec 16): on iPhone he must see Tomorrow or any day he picks, not only Today. Both are in the count pill.
test("look at tomorrow or any picked day", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  const suffix = `${info.project.name}-day-${Date.now() % 100000}`;
  const soon = `Call the plumber ${suffix}`;
  const later = `Renew passport ${suffix}`;
  const now = `Today thing ${suffix}`;
  await call("items", { title: soon, due_date: shiftDays(t, 1) });
  await call("items", { title: later, due_date: shiftDays(t, 12) });
  await call("items", { title: now, due_date: t });
  try {
    await page.goto("/actions");
    await expect(page.getByText(now, { exact: true })).toBeVisible();
    await tasksOption(page, "Tomorrow");
    await expect(page.getByText(`Showing what's due Tomorrow.`)).toBeVisible();
    await expect(page.getByText(soon, { exact: true })).toBeVisible();
    await expect(page.getByText(now, { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: /Change what shows$/ }).click();
    await page.getByLabel("Pick a day").fill(shiftDays(t, 12));
    await page.keyboard.press("Escape");
    await expect(page.getByText(later, { exact: true })).toBeVisible();
    await expect(page.getByText(soon, { exact: true })).toHaveCount(0);
    await shot(page, info.project.name, "6-picked-day");
    // It sticks after a reload, and Add a task starts on that day.
    await page.reload();
    await expect(page.getByText(later, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Add a task", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Add task" }).getByLabel("Due date")).toHaveValue(shiftDays(t, 12));
  } finally {
    await call(`items?title=like.*${suffix}*`, {}, "DELETE");
  }
});

// Ryan's Dec 17 mock: Helm's new clusters first, then existing batches, then what it left loose; groups fold.
test("Help me batch shows new clusters first, then batches, then loose", async ({ page, context }, info) => {
  const call = await rest(context);
  await call("items?done_at=is.null", { someday: true }, "PATCH");
  await call("rpc/seed_task_batches", {});
  const batches = await call<{ id: string; name: string }>("task_batches?select=id,name&order=sort_order");
  const batch = (name: string) => batches.find((b) => b.name === name)!.id;
  const tag = `z${Math.random().toString(36).slice(2, 7)}`;
  const titles = ["Lights on the house", "Game ID - Deer recognition model", "GameID updates", "Building PSLMs - personalized small language models",
    "Use my thesis to write a book on AI model drift", "Look into Church Trac", "Hockey game with the Cates", "Renew passport before spring trip"];
  const rows = await call<{ id: string; title: string }>("items", titles.map((t) => ({ title: `${t} ${tag}` })));
  const id = (t: string) => rows.find((r) => r.title.startsWith(t))!.id;
  const s = (t: string, b: string | null, n: string | null, reason: string) => ({ taskId: id(t), suggestedBatchId: b, suggestedNewBatch: n, reason });
  await page.route("**/api/ai/batch-assign", (route) => route.fulfill({ json: { suggestions: [
    s("Lights on the house", batch("Home & Errands"), null, "House chore"),
    s("Game ID", null, "GameID Development", "Same GameID app"),
    s("GameID updates", null, "GameID Development", "Same GameID app"),
    s("Building PSLMs", null, "AI Development", "AI research and models"),
    s("Use my thesis", null, "AI Development", "AI research and models"),
    s("Look into Church Trac", null, "Church & Ministry", "Church software"),
    s("Hockey game", batch("Family"), null, "Time with friends and family"),
    s("Renew passport", null, null, "One-off errand"),
  ] } }));
  try {
    await page.goto("/actions?show=all");
    await tasksOption(page, /^Help me batch/);
    const drawer = page.getByRole("dialog", { name: "Help me batch" });
    await expect(drawer.getByText("House chore")).toBeVisible();
    const names = await drawer.locator("section").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
    expect(names).toEqual(["GameID Development", "AI Development", "Church & Ministry", "Home & Errands", "Family", "Unbatched"]);
    await expect(drawer.getByRole("region", { name: "Unbatched" }).getByText("Left loose")).toBeVisible();
    await shot(page, info.project.name, "3b-help-me-batch-clusters");
    // A group folds away.
    const ai = drawer.getByRole("region", { name: "AI Development" });
    await ai.getByRole("button", { name: /AI Development/ }).first().click();
    await expect(ai.getByText("AI research and models")).toHaveCount(0);
  } finally {
    await call(`items?title=like.*${tag}*`, {}, "DELETE");
  }
});

// Ryan, 2026-12-18: add more tasks right under a batch, Teamwork-style.
test("add tasks right under a batch", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  await call("items?done_at=is.null", { someday: true }, "PATCH");
  const tag = `w${Math.random().toString(36).slice(2, 7)}`;
  const [b] = await call<{ id: string }>("task_batches", { name: `AI Tool Research ${tag}`, color: "#B42332", sort_order: 0 });
  await call("items", { title: `Use my thesis to write a book on AI model drift ${tag}`, batch_id: b.id, due_date: t });
  const one = `Compare local LLM runners ${tag}`;
  const two = `Read the drift benchmark paper ${tag}`;
  try {
    await page.goto("/actions?show=all");
    await tasksOption(page, "Batch and project");
    const group = page.getByRole("region", { name: `AI Tool Research ${tag}` });
    await group.getByRole("button", { name: `Add task to AI Tool Research ${tag}` }).click();
    const box = group.getByLabel(`New task in AI Tool Research ${tag}`);
    await expect(group.getByText("No date. Press Enter to add, Esc to close.")).toBeVisible();
    await box.fill(one);
    await box.press("Enter");
    await expect(group.getByText(one, { exact: true })).toBeVisible();
    await expect(box).toHaveValue(""); // stays open for the next one
    await box.fill(two);
    await shot(page, info.project.name, "8-add-under-batch");
    await group.getByRole("button", { name: "Add", exact: true }).click();
    await expect(group.getByText(two, { exact: true })).toBeVisible();
    await expect(group.getByText("3", { exact: true })).toBeVisible();
    await box.press("Escape");
    await expect(box).toHaveCount(0);
    const saved = await call<{ title: string; batch_id: string; due_date: string | null }>(`items?title=like.*${tag}*&select=title,batch_id,due_date`);
    expect(saved.filter((r) => r.batch_id === b.id)).toHaveLength(3);
    expect(saved.find((r) => r.title === one)!.due_date).toBeNull();
    // From Today, a task added under a batch is due today so it stays in view.
    await tasksOption(page, "Today");
    await expect(page.getByText(one, { exact: true })).toHaveCount(0);
    await group.getByRole("button", { name: `Add task to AI Tool Research ${tag}` }).click();
    await box.fill(`Due today ${tag}`);
    await box.press("Enter");
    await expect(group.getByText(`Due today ${tag}`, { exact: true })).toBeVisible();
    const [row] = await call<{ due_date: string }>(`items?title=eq.${encodeURIComponent(`Due today ${tag}`)}&select=due_date`);
    expect(row.due_date).toBe(t);
  } finally {
    await call(`items?title=like.*${tag}*`, {}, "DELETE");
    await call(`task_batches?id=eq.${b.id}`, {}, "DELETE");
  }
});
