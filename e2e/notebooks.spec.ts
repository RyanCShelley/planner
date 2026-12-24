import { expect, test, type Page } from "@playwright/test";
import { localToday, rest } from "./helpers";

// Phase 5 (Ryan, 2026-12-15): Notes become Notebooks; the devotional is written in Helm with his four prompts;
// coaching commitments become tasks only when ticked; About me is drafted by Helm and approved by him.
// Helm's AI answers are mocked; everything saved is read back from the database.

type Row = Record<string, unknown>;

async function shot(page: Page, project: string, name: string) {
  const size = page.viewportSize()!;
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: size.width, height: Math.min(2400, Math.max(size.height, height)) });
  await page.screenshot({ path: `test-results/screens/${project}-notebooks-${name}.png` });
  await page.setViewportSize(size);
}

test("devotional from Start the day, coaching commitments to Tasks, notebook settings", async ({ page, context }, info) => {
  const call = await rest(context);
  const day = localToday();
  await call(`day_checkins?day=eq.${day}`, {}, "DELETE");
  await call(`notes?entry_date=eq.${day}`, {}, "DELETE");

  // Devotional notebook: ?write=devotional opens today's conversation with Helm. Every message is kept as it is sent.
  await page.route("**/api/reflect/turn", (route) => route.fulfill({ json: { reply: "What stuck out about the lamp?", question: 1 } }));
  await page.goto("/notebooks?write=devotional");
  await expect(page).toHaveURL(/\/notebooks$/);
  const talk = page.getByRole("log", { name: "Devotional conversation" });
  const message = page.getByRole("textbox", { name: "Your message" });
  await message.fill("Psalm 119:105. A lamp lights the next step, not the whole road.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(talk.getByText("What stuck out about the lamp?")).toBeVisible();
  await message.fill("Lamp to my feet.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved as you go" })).toBeVisible();
  await expect.poll(async () => ((await call<Row>(`day_checkins?day=eq.${day}&select=start_done`))[0]?.start_done as string[] | undefined) ?? [])
    .toContain("devotional");
  await expect.poll(async () => (await call<Row>(`notes?entry_date=eq.${day}&select=fields`))[0]?.fields).toEqual([
    { q: "What did I just read?", a: "Psalm 119:105. A lamp lights the next step, not the whole road." },
    { q: "What stuck out?", a: "Lamp to my feet." },
    { q: "How does this apply to me?", a: "" },
    { q: "Prayer", a: "" },
  ]);
  await shot(page, info.project.name, "devotional");

  // Leaving before saving loses nothing: today's devotional opens on the same conversation.
  await page.goto("/notebooks?write=devotional");
  await expect(talk.getByText("Lamp to my feet.")).toBeVisible();
  expect(await call<Row>(`notes?entry_date=eq.${day}&select=id`)).toHaveLength(1);

  // Save writes it up; he can edit it, and the whole conversation stays underneath.
  await page.route("**/api/reflect/write", (route) => route.fulfill({
    json: { answers: ["Psalm 119:105. A lamp lights the next step, not the whole road.", "It is a lamp to my feet.", "", ""] },
  }));
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page.getByRole("region", { name: "What stuck out?" })).toContainText("It is a lamp to my feet.");
  await page.getByRole("button", { name: "Add Prayer" }).click();
  await page.getByRole("textbox", { name: "Prayer" }).fill("Light my next step.");
  await expect.poll(async () => ((await call<Row>(`notes?entry_date=eq.${day}&select=fields`))[0]?.fields as { a: string }[])[3].a).toBe("Light my next step.");
  await page.getByText("The whole conversation").click();
  await expect(page.getByText("What stuck out about the lamp?").first()).toBeVisible();
  await shot(page, info.project.name, "devotional-saved");

  // Coaching: Helm lists commitments; only the ticked one becomes a task, dated this week.
  const task = `Draft a not-now reply ${info.project.name} ${Date.now().toString(36)}`;
  await page.route("**/api/ai/commitments", (route) => route.fulfill({
    json: { commitments: [{ title: task, when: "week" }, { title: "Tell the team I end at 4", when: null }] },
  }));
  await page.goto("/notebooks");
  await page.getByRole("navigation", { name: "Notebooks" }).getByRole("button", { name: /Coaching/ }).click();
  await page.getByRole("button", { name: "Write today's" }).click();
  await page.getByRole("textbox", { name: "What came up", exact: true }).fill("Saying yes to too many client asks.");
  const commitments = page.getByRole("region", { name: "Commitments" });
  await commitments.getByRole("button", { name: "Find commitments" }).click();
  await expect(commitments.getByText("Helm found 2")).toBeVisible();
  await commitments.getByRole("checkbox", { name: "Tell the team I end at 4" }).uncheck();
  await shot(page, info.project.name, "coaching");
  await commitments.getByRole("button", { name: "Add 1 to Tasks" }).click();
  await expect(commitments.getByText("✓ Added 1 to Tasks")).toBeVisible();
  const items = await call<Row>(`items?title=eq.${encodeURIComponent(task)}&select=due_window`);
  expect(items).toEqual([{ due_window: "week" }]);
  expect(await call<Row>(`items?title=eq.${encodeURIComponent("Tell the team I end at 4")}&select=id`)).toHaveLength(0);

  // Notebook settings: Helm may read it can be switched off, and is saved.
  if (info.project.name === "iphone") await page.getByRole("button", { name: "Coaching" }).click();
  await page.getByRole("button", { name: "Coaching settings" }).click();
  const read = page.getByRole("checkbox", { name: /Helm may read this/ });
  await read.uncheck();
  await expect.poll(async () => (await call<Row>("notebooks?key=eq.coaching&select=ai_read"))[0]?.ai_read).toBe(false);
  await read.check();
  await expect.poll(async () => (await call<Row>("notebooks?key=eq.coaching&select=ai_read"))[0]?.ai_read).toBe(true);
});

test("About me: Helm drafts, he approves, and the ChatGPT pack uses only approved text", async ({ page, context }, info) => {
  const call = await rest(context);
  await call("helm_context?kind=eq.about", {}, "DELETE");
  await page.route("**/api/ai/about/draft", (route) => route.fulfill({
    json: { sections: [
      { section: "who", body: "Agency owner, husband, dad." },
      { section: "matters", body: "Faithfulness, Kindness, Mercy, Truthfulness, Discipline, Joy." },
      { section: "work", body: "Weekdays end at 4 PM. Client work lives in Teamwork." },
      { section: "lately", body: "Faithfulness in small steps." },
    ] },
  }));

  await page.goto("/settings#instructions"); // old links land on About me
  await expect(page.getByRole("heading", { name: "About me", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Draft About me" }).click();
  const who = page.getByRole("group", { name: "Who I am" });
  await expect(who.getByRole("textbox", { name: "Who I am text" })).toHaveValue("Agency owner, husband, dad.");
  await expect(who.getByText("Draft", { exact: true })).toBeVisible();

  // Drafts are kept, not sent: nothing is approved yet.
  await expect.poll(async () => (await call<Row>("helm_context?kind=eq.about&select=id")).length).toBe(4);
  const rows = await call<Row>("helm_context?kind=eq.about&select=section,body,draft");
  expect(rows.every((r) => r.body === "")).toBe(true);

  await who.getByRole("textbox", { name: "Who I am text" }).fill("Agency owner (SMA Marketing), husband, dad.");
  await who.getByRole("button", { name: "Approve" }).click();
  await expect(who.getByText("Approved", { exact: true })).toBeVisible();
  await page.getByRole("group", { name: "How I work" }).getByRole("button", { name: "Approve" }).click();
  const saved = await call<Row>("helm_context?kind=eq.about&section=eq.who&select=body,draft");
  expect(saved).toEqual([{ body: "Agency owner (SMA Marketing), husband, dad.", draft: null }]);

  // The ChatGPT pack shows approved text only (What matters is still a draft).
  await expect(page.getByText("Agency owner (SMA Marketing), husband, dad.", { exact: true }).last()).toBeVisible();
  const pack = page.locator("pre").first();
  await expect(pack).toHaveText("Agency owner (SMA Marketing), husband, dad.");
  await expect(page.locator("pre").nth(1)).toContainText("Weekdays end at 4 PM.");
  await shot(page, info.project.name, "about-me");

  // A section can be switched off without losing it.
  await page.getByRole("group", { name: "How I work" }).getByRole("button", { name: "Turn off" }).click();
  await expect.poll(async () => (await call<Row>("helm_context?kind=eq.about&section=eq.work&select=enabled"))[0]?.enabled).toBe(false);
});
