import { expect, test, type Locator, type Page } from "@playwright/test";
import { localToday, mondayOf, rest, shiftDays, uid } from "./helpers";

type Row = { id: string; title: string; notes: string | null; est_min: number | null; chunk: string | null; area_id: string | null; due_date: string | null; inbox_sort: number | null };
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);
const shot = (page: Page, project: string, name: string) => page.screenshot({ path: `test-results/screens/${project}-${name}.png`, fullPage: true });

async function openStep4(page: Page) {
  await page.goto("/review");
  await page.getByRole("button", { name: /Process Inbox/ }).click();
  await expect(page.getByRole("heading", { name: /4\. Process Inbox/ })).toBeVisible();
}
const row = (page: Page, title: string) => page.getByRole("listitem").filter({ has: page.getByText(title, { exact: true }) });

test("Find similar: merge the same task twice and chunk related ones, editing Helm's names first", async ({ page, context }, info) => {
  const call = await rest(context);
  const [fort] = await call<{ id: string }>("areas?name=eq.Fortitude&select=id");
  const caliberA = uid("Explore other uses for Caliber (can it do nutrition as well)");
  const caliberB = uid("Use the Caliber app for gym");
  const gymA = uid("Create a gym schedule");
  const gymB = uid("Block time on the calendar for gym dates and time");
  const [a, b, c, d] = await call<Row>("items", [
    { title: caliberA, notes: "Check meal logging", est_min: 30, area_id: null },
    { title: caliberB, notes: "Coach recommended it", est_min: 15, area_id: fort.id },
    { title: gymA, notes: null, est_min: null, area_id: fort.id },
    { title: gymB, notes: null, est_min: null, area_id: fort.id },
  ]);
  let sent: { items: { id: string }[] } | null = null;
  await page.route("**/api/ai/similar", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: { groups: [
      { kind: "merge", ids: [a.id, b.id], title: "Use Caliber for gym and check if it handles nutrition" },
      { kind: "chunk", ids: [c.id, d.id], title: "Gym plan" },
    ] } });
  });

  await openStep4(page);
  await page.getByRole("button", { name: "Find similar" }).click();
  const cards = page.getByTestId("similar-card");
  await expect(cards).toHaveCount(2);
  expect(sent!.items.map((i) => i.id)).toEqual(expect.arrayContaining([a.id, b.id, c.id, d.id]));
  await expect(row(page, caliberA).getByText("Possible duplicate")).toBeVisible();
  await expect(row(page, gymA).getByText("Related")).toBeVisible();
  await expect(cards.first().getByText("45m")).toBeVisible(); // 30 + 15
  await shot(page, info.project.name, "merge-chunk-found");

  // Merge, with the title tweaked.
  const merged = uid("Use Caliber for gym + nutrition");
  await cards.first().getByLabel("Merged title").fill(merged);
  await cards.first().getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByText(merged, { exact: true })).toBeVisible();
  await expect(page.getByText(caliberB, { exact: true })).toHaveCount(0);
  const [kept] = await call<Row>(`items?id=eq.${a.id}&select=*`);
  expect(kept).toMatchObject({ title: merged, est_min: 45, area_id: fort.id });
  expect(kept.notes).toContain("Check meal logging");
  expect(kept.notes).toContain(`From “${caliberB}”`);
  expect(kept.notes).toContain("Coach recommended it");
  expect(await call(`items?id=eq.${b.id}&select=id`)).toHaveLength(0);

  // Chunk, renamed.
  const chunkCard = page.getByTestId("similar-card");
  await expect(chunkCard).toHaveCount(1);
  await chunkCard.getByLabel("Chunk name").fill("Gym routine");
  await chunkCard.getByRole("button", { name: "Chunk", exact: true }).click();
  await expect(page.getByTestId("similar-card")).toHaveCount(0);
  const chunked = await call<Row>(`items?id=in.(${c.id},${d.id})&select=chunk`);
  expect(chunked.map((r) => r.chunk)).toEqual(["Gym routine", "Gym routine"]);

  // Sort by chunk groups them under the chunk's name.
  if (info.project.name === "mac") await page.getByRole("group", { name: "Sort" }).getByRole("button", { name: "Chunk" }).click();
  else await page.getByRole("combobox", { name: "Sort" }).selectOption("chunk");
  await expect(page.getByRole("listitem").getByText("Gym routine", { exact: true }).first()).toBeVisible();
  await shot(page, info.project.name, "merge-chunk-sorted");
  await noErrors(page);
});

test("select several tasks: merge them, chunk them, plan them for next week", async ({ page, context }, info) => {
  const call = await rest(context);
  const t1 = uid("Call Mom about Christmas");
  const t2 = uid("Ask Mom about Christmas plans");
  const t3 = uid("Buy wrapping paper");
  const t4 = uid("Order the tree stand");
  // One at a time, so each has its own created_at and the default order is stable.
  const [r1] = await call<Row>("items", { title: t1, est_min: 15 });
  const [r2] = await call<Row>("items", { title: t2, est_min: 10 });
  const [r3] = await call<Row>("items", { title: t3 });
  const [r4] = await call<Row>("items", { title: t4 });
  await openStep4(page);

  await row(page, t1).getByLabel(`Select ${t1}`).check();
  await row(page, t2).getByLabel(`Select ${t2}`).check();
  const bar = page.getByRole("toolbar", { name: "Selected tasks" });
  await expect(bar).toBeVisible();
  await shot(page, info.project.name, "merge-chunk-selected");
  await bar.getByRole("button", { name: "Merge" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Title")).toHaveValue(t1);
  await dialog.getByRole("button", { name: t2 }).click(); // start from the second title instead
  await expect(dialog.getByLabel("Title")).toHaveValue(t2);
  await shot(page, info.project.name, "merge-chunk-merge-dialog");
  await dialog.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByText(t1, { exact: true })).toHaveCount(0);
  await expect(bar).toHaveCount(0);
  const [kept] = await call<Row>(`items?id=eq.${r1.id}&select=*`);
  expect(kept).toMatchObject({ title: t2, est_min: 25 });
  expect(await call(`items?id=eq.${r2.id}&select=id`)).toHaveLength(0);

  // Chunk together, with a new name.
  await row(page, t3).getByLabel(`Select ${t3}`).check();
  await row(page, t4).getByLabel(`Select ${t4}`).check();
  await bar.getByRole("button", { name: /^Chunk/ }).click();
  await dialog.getByLabel("Chunk name").fill("Holiday prep");
  await dialog.getByRole("button", { name: "Chunk", exact: true }).click();
  await expect(row(page, t3).getByText("⧉ Holiday prep")).toBeVisible();

  // Next Week for both at once.
  await row(page, t3).getByLabel(`Select ${t3}`).check();
  await row(page, t4).getByLabel(`Select ${t4}`).check();
  await bar.getByRole("button", { name: /^Next w/i }).click();
  await expect(page.getByText(t3, { exact: true })).toHaveCount(0);
  await expect(page.getByText(t4, { exact: true })).toHaveCount(0);
  // A week window: dated next week's Sunday.
  const nextSun = shiftDays(mondayOf(localToday()), 13);
  const planned = await call<Row & { due_window: string | null }>(`items?id=in.(${r3.id},${r4.id})&select=due_date,due_window,chunk`);
  expect(planned.map((r) => r.due_date)).toEqual([nextSun, nextSun]);
  expect(planned.map((r) => r.due_window)).toEqual(["week", "week"]);
  expect(planned.map((r) => r.chunk)).toEqual(["Holiday prep", "Holiday prep"]);
  await noErrors(page);
});

test("drag to reorder saves My order", async ({ page, context }, info) => {
  const call = await rest(context);
  const titles = [uid("First thing"), uid("Second thing"), uid("Third thing")];
  const made: Row[] = [];
  for (const title of titles) made.push(...await call<Row>("items", { title }));
  await openStep4(page);
  // Start from another sort: a drag switches it to My order.
  if (info.project.name === "mac") await page.getByRole("group", { name: "Sort" }).getByRole("button", { name: "Oldest" }).click();
  else await page.getByRole("combobox", { name: "Sort" }).selectOption("oldest");

  // Move the third above the first.
  if (info.project.name === "mac") {
    await row(page, titles[1]).evaluate((el) => el.scrollIntoView({ block: "center" }));
    const handle = row(page, titles[2]).locator("[data-reorder-handle]");
    const target = await row(page, titles[0]).boundingBox();
    const h = (await handle.boundingBox())!;
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(h.x + h.width / 2, h.y - ((h.y - target!.y + 4) * i) / 8);
    await shot(page, info.project.name, "merge-chunk-dragging");
    await page.mouse.up();
  } else {
    await holdAndDrag(page, row(page, titles[2]), row(page, titles[0]), "iphone-merge-chunk-dragging.png");
  }

  await expect.poll(async () => {
    const rows = await call<Row>(`items?id=in.(${made.map((m) => m.id).join(",")})&select=id,inbox_sort`);
    const sortOf = (id: string) => rows.find((r) => r.id === id)!.inbox_sort ?? 0;
    return sortOf(made[2].id) < sortOf(made[0].id) && sortOf(made[0].id) < sortOf(made[1].id);
  }).toBe(true);
  // The list shows it, and the sort is now My order.
  const order = await page.getByRole("list", { name: "Inbox to process" }).getByRole("listitem").allInnerTexts();
  const at = (t: string) => order.findIndex((text) => text.includes(t));
  expect(at(titles[2])).toBeLessThan(at(titles[0]));
  if (info.project.name === "mac") await expect(page.getByRole("button", { name: "My order" })).toHaveAttribute("aria-pressed", "true");
  else await expect(page.getByRole("combobox", { name: "Sort" })).toHaveValue("mine");
  await noErrors(page);
});

test("Organize with Helm in the Inbox also suggests merging look-alikes", async ({ page, context }, info) => {
  const call = await rest(context);
  const x = uid("Renew passport");
  const y = uid("Get passport renewed before March");
  const [rx, ry] = await call<Row>("items", [{ title: x }, { title: y }]);
  await page.route("**/api/ai/triage-batch", (route) => route.fulfill({ json: { suggestions: [] } }));
  await page.route("**/api/ai/similar", (route) => route.fulfill({ json: { groups: [{ kind: "merge", ids: [rx.id, ry.id], title: "Renew passport before March" }] } }));
  await page.goto("/inbox");
  await page.getByRole("button", { name: "Organize with Helm" }).click();
  const card = page.getByTestId("similar-card");
  await expect(card).toBeVisible();
  await expect(page.getByLabel("Helm suggestions").getByText("Looks alike · 1")).toBeVisible();
  await page.getByLabel("Helm suggestions").screenshot({ path: `test-results/screens/${info.project.name}-inbox-looks-alike.png` });
  await card.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(card).toHaveCount(0);
  const [kept] = await call<Row>(`items?id=eq.${rx.id}&select=title`);
  expect(kept.title).toBe("Renew passport before March");
  expect(await call(`items?id=eq.${ry.id}&select=id`)).toHaveLength(0);
  await noErrors(page);
});

/** A real touch long press, then a drag (Chromium touch events), so the code runs as it does on an iPhone. */
async function holdAndDrag(page: Page, from: Locator, to: Locator, shotName?: string) {
  await from.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const a = (await from.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...start, id: 1 }] });
  await page.waitForTimeout(650);
  const b = (await to.boundingBox())!;
  const end = { x: start.x, y: b.y + 4 };
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: end.x, y: start.y + ((end.y - start.y) * i) / 10, id: 1 }] });
  }
  if (shotName) await page.screenshot({ path: `test-results/screens/${shotName}` });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}
