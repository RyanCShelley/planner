import { expect, test } from "@playwright/test";
import { makeProject, uid } from "./helpers";

// One private, view-only link shows only the projects switched on for the coach; turning it off locks it at once.
test("share picked projects with a coach link, and export a project as PDF", async ({ page, context, browser }, info) => {
  const title = uid("Launch the client portal");
  const { call, project, goal } = await makeProject(context, title, { purpose: "<p>Stop losing client files.</p>" });
  const hidden = await makeProject(context, uid("Private family plan"));
  const [beta] = await call<{ id: string }>("milestones", { goal_id: goal.id, title: "Portal beta live", sort: 0 });
  const action = uid("Build upload page");
  await call("items", { title: action, notes: "secret note", project_id: project.id, area_id: project.area_id, milestone_id: beta.id });

  await page.goto(`/projects/${project.id}`);
  await page.getByRole("button", { name: "Share with coach" }).click();
  const dialog = page.getByRole("dialog", { name: "Share with your coach" });
  await dialog.getByRole("switch", { name: "Share this project with your coach" }).check();
  await expect(dialog.getByRole("listitem").filter({ hasText: title })).toBeVisible();
  const linkField = dialog.getByRole("textbox", { name: "Coach link" });
  if (!(await linkField.isVisible())) await dialog.getByRole("button", { name: "Create coach link" }).click();
  await expect(linkField).toHaveValue(/\/coach\/[0-9a-f]{64}$/);
  const url = await linkField.inputValue();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-coach-share-dialog.png` });

  // The coach: no sign-in.
  const coachContext = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: page.viewportSize() ?? undefined });
  const coach = await coachContext.newPage();
  await coach.goto(url);
  const report = coach.getByRole("article", { name: title });
  await expect(report.getByRole("heading", { name: title })).toBeVisible();
  await expect(report.getByText("Stop losing client files.")).toBeVisible();
  await expect(report.getByRole("listitem", { name: "Portal beta live" }).getByText(action)).toBeVisible();
  await expect(report.getByText("0/1 actions")).toBeVisible();
  await expect(coach.getByText(hidden.project.id)).toHaveCount(0);
  await expect(coach.getByText(/Private family plan/)).toHaveCount(0);
  await expect(coach.getByText("secret note")).toHaveCount(0);
  await coach.screenshot({ path: `test-results/screens/${info.project.name}-coach-view.png`, fullPage: true });

  // Turning the link off locks the coach out right away.
  await dialog.getByRole("button", { name: "Turn off link" }).click();
  await expect(dialog.getByRole("button", { name: "Create coach link" })).toBeVisible();
  await coach.reload();
  await expect(coach.getByText("This link has expired or was turned off.")).toBeVisible();
  await coachContext.close();

  // PDF export: a clean print page of the project.
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.goto(`/print/projects/${project.id}?print=0`);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("listitem", { name: "Portal beta live" })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await page.screenshot({ path: `test-results/screens/${info.project.name}-project-pdf.png`, fullPage: true });
});
