import { expect, test } from "@playwright/test";
import { localToday, makeProject, projectStep, shiftDays, tasksOption, uid } from "./helpers";

// One-off actions go straight into a project, without the Brain Dump and chunking.
test("add a single action to a project, with and without a date", async ({ page, context }, info) => {
  const projectName = uid("Launch the podcast");
  const { call, project, goal } = await makeProject(context, projectName);
  await page.goto(`/projects/${project.id}`);
  await projectStep(page, "Schedule");

  // Undated: Enter saves it.
  const plain = uid("Email the guest list");
  const input = page.getByRole("textbox", { name: "Add an action" });
  await input.fill(plain);
  const first = page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === "POST");
  await input.press("Enter");
  expect((await first).ok()).toBe(true);
  await expect(page.getByRole("textbox", { name: `Title of ${plain}` })).toBeVisible();
  await expect(input).toHaveValue("");

  // Dated through the schedule picker: Tomorrow.
  const dated = uid("Book the studio");
  await input.fill(dated);
  await page.getByRole("button", { name: "Pick a date" }).click();
  await page.getByRole("option", { name: /Tomorrow/ }).click();
  await expect(page.getByRole("button", { name: "Date: Tomorrow" })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-project-add-action.png`, fullPage: true });
  const second = page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Add action", exact: true }).click();
  expect((await second).ok()).toBe(true);
  await expect(page.getByRole("textbox", { name: `Title of ${dated}` })).toBeVisible();
  // The date resets for the next action.
  await expect(page.getByRole("button", { name: "Pick a date" })).toBeVisible();

  // Both belong to the project, its area and its goal.
  const rows = await call<{ title: string; area_id: string; goal_id: string; due_date: string | null }>(
    `items?project_id=eq.${project.id}&select=title,area_id,goal_id,due_date&order=created_at`,
  );
  expect(rows.map((r) => r.title)).toEqual([plain, dated]);
  for (const r of rows) {
    expect(r.area_id).toBe(project.area_id);
    expect(r.goal_id).toBe(goal.id);
  }
  expect(rows[0].due_date).toBeNull();
  expect(rows[1].due_date).toBe(shiftDays(localToday(), 1));

  // The undated one is in Tasks > No date, tagged with its project, and under it when grouped that way.
  await page.goto("/actions?show=nodate");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: plain, exact: true })).toHaveAccessibleDescription(new RegExp(projectName));
  await tasksOption(page, "Batch and project");
  await expect(page.getByRole("region", { name: projectName }).getByText(plain, { exact: true })).toBeVisible();
});
