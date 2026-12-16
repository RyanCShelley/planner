import { expect, test, type Page } from "@playwright/test";
import { localToday, makeProject, uid } from "./helpers";

// Every project has exactly one goal: its Goal box. Project tasks serve it, and its links lead to the project.
const taskPanel = (page: Page) => page.getByRole("dialog", { name: "Task", exact: true });

test("a new project starts with its goal, and the Goal box edits it", async ({ page }, info) => {
  await page.goto("/projects");
  await page.getByRole("button", { name: "New project in Family" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}/);
  const goalBox = page.getByRole("textbox", { name: "Project goal" });
  await expect(goalBox).toHaveValue("New project");

  const outcome = uid("A treehouse the kids use all summer");
  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/goals") && r.request().method() === "PATCH");
  await goalBox.fill(outcome);
  await goalBox.press("Enter");
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Project goal" })).toHaveValue(outcome);
  // Milestones and the weekly rhythm were taken off the project page on 2026-12-15.
  await expect(page.getByRole("status", { name: "Pace" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Weekly rhythm" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Capture & chunk/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Sort & sequence/ })).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-project-goal.png`, fullPage: true });

  // The project card shows the goal.
  await page.goto("/projects");
  await expect(page.getByRole("link").filter({ hasText: outcome })).toBeVisible();
});

test("filing a task to a project links it to the project's goal, which opens the project page", async ({ page, context }) => {
  const projectTitle = uid("Finish the manuscript");
  const { call, project, goal } = await makeProject(context, projectTitle);
  const outcome = uid("Manuscript sent to the publisher");
  const task = uid("Write chapter 4");
  await call("items", { title: task });

  // Rename the project goal through the project page so the row shows a distinct goal title.
  await page.goto(`/projects/${project.id}`);
  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/goals") && r.request().method() === "PATCH");
  await page.getByRole("textbox", { name: "Project goal" }).fill(outcome);
  await page.getByRole("textbox", { name: "Project goal" }).press("Enter");
  expect((await saved).ok()).toBe(true);

  await page.goto("/actions?show=nodate");
  await page.getByRole("button", { name: task, exact: true }).click();
  const card = taskPanel(page);
  await expect(card.getByRole("region", { name: "Goal" })).toHaveCount(0);
  await card.getByRole("button", { name: "Project", exact: true }).click();
  await card.getByRole("combobox", { name: "Project" }).selectOption({ label: projectTitle });
  // Picking the project links its goal straight away.
  const goalSection = card.getByRole("region", { name: "Goal" });
  await expect(goalSection.getByRole("link", { name: outcome })).toHaveAttribute("href", `/projects/${project.id}`);
  const patched = page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === "PATCH");
  await card.getByRole("button", { name: "Save", exact: true }).click();
  expect((await patched).ok()).toBe(true);

  // Filed to a project with no date, it sits under that project in Tasks > No date.
  await page.reload();
  await expect(page.getByRole("region", { name: projectTitle }).getByRole("button", { name: task, exact: true })).toBeVisible();
  // Dated for today, it opens from Today, and its goal link leads to the project.
  await call(`items?title=eq.${encodeURIComponent(task)}`, { due_date: localToday() }, "PATCH");
  await page.goto("/actions?show=today");
  await page.getByRole("button", { name: task, exact: true }).click();
  await taskPanel(page).getByRole("region", { name: "Goal" }).getByRole("link", { name: outcome }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`));

  // The old goal address for a project goal lands on the project page too.
  await page.goto(`/goals/${goal.id}`);
  await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`));
});
