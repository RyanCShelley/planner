import { expect, test } from "@playwright/test";
import { localToday, makeGoal, rest, uid } from "./helpers";

// B2: completing a task shows how its goal's week is going. (Linking a goal by hand was cut on 2026-12-16;
// a task gets its goal from its project, see project-goal.spec.ts.)

test("completing a linked task shows the goal's progress this week, and Undo takes it back", async ({ page, context }, info) => {
  const goalTitle = uid("Run a 10K");
  const first = uid("Easy 3 mile run");
  const second = uid("Interval session");
  const { call, goal } = await makeGoal(context, goalTitle, { purpose: "Health for the long haul." });
  const due = localToday();
  for (const title of [first, second]) await call("items", { title, goal_id: goal.id, area_id: goal.area_id, due_date: due });

  await page.goto("/actions?show=today");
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

test("completing a task with no goal shows no goal line", async ({ page, context }) => {
  const task = uid("Take out the trash");
  const call = await rest(context);
  await call("items", { title: task, due_date: localToday() });
  await page.goto("/actions?show=today");
  await page.getByRole("checkbox", { name: `Mark ${task} complete`, exact: true }).check();
  const toast = page.getByRole("status").filter({ hasText: "Task completed" });
  await expect(toast).toBeVisible();
  await expect(toast).not.toContainText("goal");
  await expect(toast).not.toContainText("actions toward");
});
