import { expect, test, type Page } from "@playwright/test";
import { localToday, makeGoal, mondayOf, rest, shiftDays, uid } from "./helpers";

// B4 + B5: milestones against time used, and the opt-in weekly rhythm with freezes.
const pace = (page: Page) => page.getByRole("status", { name: "Pace" });

async function addMilestone(page: Page, title: string) {
  await page.getByRole("textbox", { name: "New milestone" }).fill(title);
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await expect(page.getByRole("listitem", { name: title })).toBeVisible();
}

test("milestones read against time used from start to target date", async ({ page, context }, info) => {
  const today = localToday();
  const { goal } = await makeGoal(context, uid("Finish the manuscript"), { start_date: shiftDays(today, -50), target_date: shiftDays(today, 50) });
  await page.goto(`/goals/${goal.id}`);
  await expect(pace(page)).toContainText("No milestones yet · 50% of the time used");

  const names = ["Outline", "Draft part one", "Draft part two", "Edit"].map((n) => uid(n));
  for (const name of names) await addMilestone(page, name);
  await expect(pace(page)).toContainText("0 of 4 milestones · 50% of the time used");
  await expect(pace(page)).toContainText("Behind pace");

  // Two of four done at the halfway point is on pace; a third is ahead.
  await page.getByRole("checkbox", { name: `Mark ${names[0]} done` }).check();
  await page.getByRole("checkbox", { name: `Mark ${names[1]} done` }).check();
  await expect(pace(page)).toContainText("On pace");
  await page.getByRole("checkbox", { name: `Mark ${names[2]} done` }).check();
  await expect(pace(page)).toContainText("3 of 4 milestones");
  await expect(pace(page)).toContainText("Ahead of pace");

  // Order and done state persist.
  const order = () => page.getByRole("textbox", { name: "Milestone", exact: true }).evaluateAll((inputs) => inputs.map((i) => (i as HTMLInputElement).value));
  await page.getByRole("button", { name: `Move ${names[3]} up` }).click();
  await expect.poll(order).toEqual([names[0], names[1], names[3], names[2]]);
  await page.reload();
  await expect.poll(order).toEqual([names[0], names[1], names[3], names[2]]);
  await expect(pace(page)).toContainText("Ahead of pace");
  if (info.project.name === "mac") await page.screenshot({ path: "test-results/screens/mac-goal-pacing.png", fullPage: true });

  await page.getByRole("button", { name: `Delete ${names[3]}` }).click();
  await expect(page.getByRole("listitem", { name: names[3] })).toHaveCount(0);
  await expect(pace(page)).toContainText("3 of 3 milestones");
});

test("without a target date the pace reads plainly, and the start date is editable", async ({ page, context }) => {
  const today = localToday();
  const { goal } = await makeGoal(context, uid("Learn Greek"));
  await page.goto(`/goals/${goal.id}`);
  // A new goal starts today.
  await expect(page.getByLabel("Start")).toHaveValue(today);
  await addMilestone(page, uid("Alphabet"));
  await expect(pace(page)).toContainText("0 of 1 milestones");
  await expect(pace(page)).toContainText("No target date");

  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/goals") && r.request().method() === "PATCH");
  await page.getByLabel("Start").fill(shiftDays(today, -30));
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(page.getByLabel("Start")).toHaveValue(shiftDays(today, -30));
});

test("weekly rhythm is off until switched on, then shows five weeks with a freeze", async ({ page, context }, info) => {
  const today = localToday();
  const thisWeek = mondayOf(today);
  const lastWeek = shiftDays(thisWeek, -7);
  const twoAgo = shiftDays(thisWeek, -14);
  const { call, goal } = await makeGoal(context, uid("Strength training"), {}, "Fortitude");
  // Two completions last week (on target for 2), one so far this week. Noon in New York either side of DST.
  for (const day of [lastWeek, shiftDays(lastWeek, 2), thisWeek]) {
    await call("item_completions", { goal_id: goal.id, area_id: goal.area_id, completed_at: `${day}T17:00:00Z` });
  }

  await page.goto(`/goals/${goal.id}`);
  const rhythm = page.getByRole("region", { name: "Weekly rhythm" });
  await expect(rhythm).toContainText("Off.");
  await expect(rhythm.getByRole("list", { name: "Last five weeks" })).toHaveCount(0);

  await rhythm.getByRole("button", { name: "Set a weekly target" }).click();
  await rhythm.getByRole("spinbutton", { name: "Actions per week" }).fill("2");
  await rhythm.getByRole("button", { name: "Save target" }).click();
  await expect(rhythm).toContainText("2 actions a week");

  const weeks = rhythm.getByRole("list", { name: "Last five weeks" }).getByRole("listitem");
  await expect(weeks).toHaveCount(5);
  await expect(weeks.nth(3)).toHaveAccessibleName(/on target, 2 of 2/);
  await expect(weeks.nth(4)).toHaveAccessibleName(/in progress, 1 of 2/);
  await expect(weeks.nth(2)).toHaveAccessibleName(/not reached, 0 of 2/);
  await expect(rhythm).toContainText("1 week on target, 0 frozen");

  // Freeze the week two weeks back; it stops counting as missed.
  await weeks.nth(2).getByRole("button", { name: /^Freeze week/ }).click();
  await expect(weeks.nth(2)).toHaveAccessibleName(/frozen/);
  await expect(rhythm).toContainText("1 week on target, 1 frozen");
  const sameMonth = twoAgo.slice(0, 7) === today.slice(0, 7);
  await expect(rhythm).toContainText(sameMonth ? "0 freezes left this month" : "1 freeze left this month");
  // No missed copy anywhere.
  await expect(rhythm).not.toContainText(/missed|failed|broke/i);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-weekly-rhythm.png`, fullPage: true });

  await weeks.nth(2).getByRole("button", { name: /^Unfreeze week/ }).click();
  await expect(weeks.nth(2)).toHaveAccessibleName(/not reached/);
  await rhythm.getByRole("button", { name: "Turn off" }).click();
  await expect(rhythm).toContainText("Off.");
});

test("the weekly review counts a project's progress by milestones when its goals have them", async ({ page, context }) => {
  const call = await rest(context);
  const [area] = await call<{ id: string }>("areas?name=eq.Family&select=id");
  const projectTitle = uid("Build the treehouse");
  const [project] = await call<{ id: string }>("projects", { area_id: area.id, title: projectTitle });
  const [goal] = await call<{ id: string }>("goals", { area_id: area.id, project_id: project.id, goal: uid("Treehouse done") });
  await call("milestones", [
    { goal_id: goal.id, title: "Plans", sort: 0, done_at: new Date().toISOString() },
    { goal_id: goal.id, title: "Platform", sort: 1, done_at: null },
    { goal_id: goal.id, title: "Roof", sort: 2, done_at: null },
  ]);
  await page.goto("/review");
  await page.getByRole("button", { name: /Review Projects/ }).click();
  await expect(page.getByRole("link", { name: new RegExp(projectTitle) })).toContainText("1/3 milestones (33%)");
});
