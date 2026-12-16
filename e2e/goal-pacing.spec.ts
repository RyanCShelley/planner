import { expect, test } from "@playwright/test";
import { makeProject, uid } from "./helpers";

// Milestones still count in the weekly review. Standalone goal pages were cut on 2026-12-16.
test("the weekly review counts a project's progress by milestones when it has them", async ({ page, context }) => {
  const projectTitle = uid("Build the treehouse");
  const { call, goal } = await makeProject(context, projectTitle, {}, "Family");
  await call("milestones", [
    { goal_id: goal.id, title: "Plans", sort: 0, done_at: new Date().toISOString() },
    { goal_id: goal.id, title: "Platform", sort: 1, done_at: null },
    { goal_id: goal.id, title: "Roof", sort: 2, done_at: null },
  ]);
  await page.goto("/review");
  await page.getByRole("button", { name: /Review Projects/ }).click();
  await expect(page.getByRole("link", { name: new RegExp(projectTitle) })).toContainText("1/3 milestones (33%)");
});
