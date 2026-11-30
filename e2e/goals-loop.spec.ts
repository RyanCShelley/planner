import { expect, test, type BrowserContext, type Page } from "@playwright/test";

// B1 + B2: every task shows the goal it serves, and completing one shows how the goal's week is going.
const uid = (p: string) => `${p} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const taskPanel = (page: Page) => page.getByRole("dialog", { name: "Task", exact: true });
const rowOf = (page: Page, title: string) => page.getByRole("listitem").filter({ has: page.getByRole("button", { name: title, exact: true }) });

/** Calls Supabase REST as the signed-in test user, to set up goals the UI only creates through AI chunking. */
async function rest(context: BrowserContext) {
  const cookies = (await context.cookies()).filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name));
  const raw = cookies.map((c) => c.value).join("");
  const session = JSON.parse(raw.startsWith("base64-") ? Buffer.from(raw.slice(7), "base64url").toString() : decodeURIComponent(raw));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const headers = {
    apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    Authorization: `Bearer ${session.access_token}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };
  return async function call<T = Record<string, string>>(path: string, body?: unknown): Promise<T[]> {
    const res = await fetch(`${url}/rest/v1/${path}`, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined });
    if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
    return res.json();
  };
}

async function makeGoal(context: BrowserContext, goal: string, purpose: string) {
  const call = await rest(context);
  const [faith] = await call<{ id: string }>("areas?name=eq.Faith&select=id");
  const [row] = await call<{ id: string; area_id: string }>("goals", { area_id: faith.id, goal, purpose });
  return { call, goal: row };
}

const localToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

test("a task links to a goal from its details card, then shows the goal on its row and in the card", async ({ page, context }, info) => {
  const goalTitle = uid("Read the Bible in a year");
  const purpose = "To know God's word more deeply.";
  const task = uid("Read Genesis 1");
  const { goal } = await makeGoal(context, goalTitle, purpose);

  await page.goto("/inbox");
  await page.getByRole("button", { name: "Quick Capture", exact: true }).click();
  const capture = page.getByRole("dialog", { name: "Quick Capture" });
  await capture.getByRole("textbox", { name: "Task text" }).fill(task);
  await capture.getByRole("button", { name: "Save to Inbox" }).click();
  await expect(capture).toHaveCount(0);

  // No goal yet: the row stays one line and only the card offers linking.
  await expect(rowOf(page, task).getByText("Toward goal:")).toHaveCount(0);
  await page.getByRole("button", { name: task, exact: true }).click();
  const card = taskPanel(page);
  await expect(card.getByText("No goal linked")).toBeVisible();
  await card.getByRole("button", { name: "Link goal" }).click();
  await card.getByRole("combobox", { name: "Goal" }).selectOption({ label: goalTitle });
  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === "PATCH");
  await card.getByRole("button", { name: "Save", exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await expect(card).toHaveCount(0);

  // The row now carries the goal on a second line, and the link survives a reload.
  await page.reload();
  // Rows stay one line: the goal name shows inline on wide screens, and is always in the row's description.
  if (info.project.name === "mac") await expect(rowOf(page, task).getByText(goalTitle, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: task, exact: true })).toHaveAccessibleDescription(new RegExp(`Toward goal: ${goalTitle}`));
  // Linking to a Faith goal also files the task under Faith.
  await expect(rowOf(page, task).getByText("Faith", { exact: true })).toBeVisible();
  if (info.project.name === "mac") await page.screenshot({ path: "test-results/screens/mac-goal-row.png" });

  await page.getByRole("button", { name: task, exact: true }).click();
  const goalSection = taskPanel(page).getByRole("region", { name: "Goal" });
  await expect(goalSection.getByRole("link", { name: goalTitle })).toHaveAttribute("href", `/goals/${goal.id}`);
  await expect(goalSection.getByText(purpose)).toBeVisible();
  await expect(goalSection.getByText("No goal linked")).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-goal-card.png` });
});

test("completing a linked task shows the goal's progress this week, and Undo takes it back", async ({ page, context }, info) => {
  const goalTitle = uid("Run a 10K");
  const first = uid("Easy 3 mile run");
  const second = uid("Interval session");
  const { call, goal } = await makeGoal(context, goalTitle, "Health for the long haul.");
  const due = localToday();
  for (const title of [first, second]) await call("items", { title, goal_id: goal.id, area_id: goal.area_id, due_date: due });

  await page.goto("/actions");
  await page.getByRole("checkbox", { name: `Mark ${first} complete`, exact: true }).check();
  const toast = page.getByRole("status").filter({ hasText: "Task completed" });
  await expect(toast).toContainText(`1 of 2 actions toward ${goalTitle} this week`);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-goal-toast.png` });

  // Undo reopens the task, so finishing the other one still counts one done.
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("checkbox", { name: `Mark ${first} complete`, exact: true })).not.toBeChecked();
  await page.getByRole("checkbox", { name: `Mark ${second} complete`, exact: true }).check();
  await expect(toast).toContainText(`1 of 2 actions toward ${goalTitle} this week`);

  await page.getByRole("checkbox", { name: `Mark ${first} complete`, exact: true }).check();
  await expect(toast).toContainText(`2 of 2 actions toward ${goalTitle} this week`);
});

test("completing a task with no goal says it isn't linked yet", async ({ page, context }) => {
  const task = uid("Take out the trash");
  const call = await rest(context);
  await call("items", { title: task, due_date: localToday() });
  await page.goto("/actions");
  await page.getByRole("checkbox", { name: `Mark ${task} complete`, exact: true }).check();
  const toast = page.getByRole("status").filter({ hasText: "Task completed" });
  await expect(toast).toContainText("Not linked to a goal yet");
  await expect(toast).not.toContainText("actions toward");
});
