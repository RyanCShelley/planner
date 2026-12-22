import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { localToday, makeProject, rest, shiftDays, uid } from "./helpers";

// Phase 4a: celebrations in proportion to the win, a menu Ryan writes, and a wins log.
// Other tests' finished milestones and projects are marked as already celebrated first, so only
// the wins made here prompt.

async function drain(context: BrowserContext) {
  const call = await rest(context);
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const today = localToday();
  await call(`items?picked_for=eq.${today}`, { picked_for: null, pick_rank: null }, "PATCH");
  await call("wins?kind=eq.three", {}, "DELETE");
  const old = [
    ...(await call<{ id: string; title: string }>(`milestones?done_at=gte.${since}&select=id,title`)).map((m) => ({ kind: "milestone", ref_key: m.id, title: m.title })),
    ...(await call<{ id: string; title: string }>(`projects?status=eq.done&select=id,title`)).map((p) => ({ kind: "project", ref_key: p.id, title: p.title })),
    ...(await call<{ id: string; goal: string }>(`goals?status=eq.done&project_id=is.null&select=id,goal`)).map((g) => ({ kind: "goal", ref_key: g.id, title: g.goal })),
  ];
  for (const w of old) await call("wins?on_conflict=user_id,kind,ref_key", w).catch(() => {});
  await call("disciplines?archived_at=is.null", { archived_at: new Date().toISOString() }, "PATCH");
  return call;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("helm:e2e-celebrate", "1"));
});

/** The menu's items in one need's card (they are editable inputs, so read their values). */
const menuIn = (page: Page, need: string) =>
  page.getByRole("region", { name: need }).getByRole("textbox", { name: "Celebration" }).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));

const shot = (page: Page, project: string, name: string) => page.screenshot({ path: `test-results/screens/celebrate/${project}-${name}.png` });

test("finishing Today's top 3 plays the short moment, once", async ({ page, context }, info) => {
  const call = await drain(context);
  const today = localToday();
  const titles = ["Finish proposal", "Gym: lower body", "Plan date night"].map((t) => uid(t));
  for (const [i, title] of titles.entries()) {
    await call("items", { title, due_date: today, picked_for: today, pick_rank: i + 1, ...(i < 2 ? { done_at: new Date().toISOString() } : {}) });
  }
  // Today's top 3 left the hub (2026-12-16); the moment plays wherever the last pick is ticked off.
  await page.goto("/actions?show=today");
  await page.getByRole("checkbox", { name: `Mark ${titles[2]} complete` }).click();
  const moment = page.locator('[data-celebration="three"]');
  await expect(moment).toContainText("Three for three.");
  await page.waitForTimeout(700);
  await shot(page, info.project.name, "1-three");
  await expect(moment).toHaveCount(0, { timeout: 5000 });
  // Logged once: a reload doesn't play it again.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(moment).toHaveCount(0);
  expect(await call(`wins?kind=eq.three&ref_key=eq.${today}`)).toHaveLength(1);
});

test("a milestone asks for a celebration from the menu, with the project's why", async ({ page, context }, info) => {
  await drain(context);
  const { call, goal } = await makeProject(context, uid("Get strong for 40"), { purpose: "Keep up with my kids for decades." }, "Fortitude");
  const title = uid("8 weeks of three gym days");
  const [m] = await call<{ id: string }>("milestones", { goal_id: goal.id, title });
  // Seed the menu and finish the milestone before any page is open: an open page would log the
  // win over realtime, and a reload right after would find it already logged and show nothing.
  await call("rpc/seed_celebrations", {});
  await call(`milestones?id=eq.${m.id}`, { done_at: new Date().toISOString() }, "PATCH");
  await page.goto("/celebrate");

  const card = page.getByRole("dialog", { name: "Milestone reached" });
  await expect(card).toContainText(title);
  await expect(card).toContainText("Keep up with my kids for decades.");
  // No celebration picked yet, so the nudge names a need never fed; M items come first.
  await expect(card.getByTestId("needs-nudge")).toContainText("hasn't had a celebration yet");
  const options = card.getByRole("radio");
  await expect(options).toHaveCount(4);
  await shot(page, info.project.name, "2-milestone");
  // The first offer is an M item for a need not fed yet; pick it.
  const first = options.first();
  await expect(first).toHaveAttribute("aria-checked", "true");
  const label = (await first.textContent())!;
  const need = ["Certainty", "Variety", "Significance", "Connection", "Growth", "Contribution"].find((n) => label.endsWith(n))!;
  const pick = label.slice(0, -need.length);
  await card.getByRole("button", { name: "Celebrate" }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText(`Celebrate: ${pick}`)).toBeVisible();

  await page.getByRole("button", { name: "Wins" }).click();
  const row = page.getByRole("listitem").filter({ hasText: title });
  await expect(row).toContainText(pick);
  await expect(row).toContainText(need);
});

test("a finished project gets the recap; Later keeps the win for the Wins tab", async ({ page, context }, info) => {
  await drain(context);
  const { call, project, goal } = await makeProject(context, uid("Launch the client portal"),
    { purpose: "Give clients one place to see their work.", start_date: shiftDays(localToday(), -82) }, "Field & Function");
  for (const t of ["Spec", "Build", "Ship"]) await call("items", { title: uid(t), project_id: project.id, goal_id: goal.id, area_id: project.area_id, done_at: new Date().toISOString() });
  await call("milestones", { goal_id: goal.id, title: uid("Beta"), done_at: new Date().toISOString() });
  await drain(context); // the milestone above isn't the point here
  await call(`projects?id=eq.${project.id}`, { status: "done" }, "PATCH");
  await page.goto("/projects");

  const recap = page.getByRole("dialog", { name: "Project complete" });
  await expect(recap).toContainText("Launch the client portal");
  await expect(recap).toContainText("83days");
  await expect(recap).toContainText("3actions done");
  await expect(recap).toContainText("1 / 1milestones");
  await expect(recap).toContainText("Give clients one place to see their work.");
  await expect(recap.getByRole("button", { name: "Share…" })).toBeVisible();
  await page.waitForTimeout(400);
  await shot(page, info.project.name, "3-project");
  await recap.getByRole("button", { name: "Later" }).click();
  await expect(recap).toHaveCount(0);

  await page.goto("/celebrate");
  await page.getByRole("button", { name: "Wins" }).click();
  const row = page.getByRole("listitem").filter({ hasText: "Launch the client portal" });
  await row.getByRole("button", { name: "Pick a celebration" }).click();
  await expect(recap).toBeVisible();
  await recap.getByRole("button", { name: "Celebrate" }).click();
  await expect(row.getByRole("button", { name: "Pick a celebration" })).toHaveCount(0);
});

test("a 7-day discipline streak gets a small celebration", async ({ page, context }, info) => {
  const call = await drain(context);
  const today = localToday();
  const name = uid("Morning Scripture");
  const [d] = await call<{ id: string }>("disciplines", { name, cadence: "daily", start_date: shiftDays(today, -6), why: "Start the day anchored." });
  for (let i = 0; i < 7; i++) await call("discipline_checks", { discipline_id: d.id, day: shiftDays(today, -i) });
  await page.goto("/disciplines");
  const card = page.getByRole("dialog", { name: "7-day streak" });
  await expect(card).toContainText(name);
  await expect(card).toContainText("Start the day anchored.");
  await shot(page, info.project.name, "4-streak");
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toHaveCount(0);
});

test("the menu: seeded by need, add, resize and remove items", async ({ page }, info) => {
  await page.goto("/celebrate");
  const growth = page.getByRole("region", { name: "Growth" });
  await expect.poll(() => menuIn(page, "Growth")).toContain("New lifting shoes");
  const name = uid("Guitar lesson");
  await growth.getByRole("button", { name: "Add" }).click();
  await growth.getByLabel("New Growth celebration").fill(name);
  await growth.getByLabel("Size", { exact: true }).selectOption("S");
  await growth.getByRole("button", { name: "Add", exact: true }).click();
  await expect.poll(() => menuIn(page, "Growth")).toContain(name);
  await growth.getByLabel(`Size of ${name}`).selectOption("L");
  await expect(growth.getByLabel(`Size of ${name}`)).toHaveValue("L");
  await shot(page, info.project.name, "5-menu");
  await growth.getByRole("button", { name: `Remove ${name}` }).click();
  await expect.poll(() => menuIn(page, "Growth")).not.toContain(name);
});
