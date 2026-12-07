import { expect, test, type Page } from "@playwright/test";
import { makeProject, uid } from "./helpers";

const saved = (page: Page, method = "PATCH") =>
  page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === method && r.ok());

// After chunking: edit actions, rename and grow chunks, attach actions to milestones; Helm asks before ticking a milestone.
test("edit project actions and attach them to milestones", async ({ page, context }, info) => {
  const { call, project, goal } = await makeProject(context, uid("Launch the client portal"));
  const [beta] = await call<{ id: string }>("milestones", { goal_id: goal.id, title: "Portal beta live", sort: 0 });
  const upload = uid("Build upload page");
  const staging = uid("Set up staging");
  await call("items", [
    { title: upload, chunk: "Build", project_id: project.id, area_id: project.area_id },
    { title: staging, chunk: "Build", project_id: project.id, area_id: project.area_id },
  ]);
  await page.goto(`/projects/${project.id}`);
  const actions = page.locator("section").filter({ has: page.getByRole("heading", { name: /^Massive Action Plan/ }) });
  await expect(actions.getByRole("heading", { name: "Build" })).toBeVisible();

  // Click a title and edit it in place.
  const renamed = `${upload} (25 MB cap)`;
  const title = actions.getByRole("textbox", { name: `Title of ${upload}` });
  await title.fill(renamed);
  let write = saved(page);
  await title.press("Enter");
  await write;

  // Rename the chunk: every action in it follows.
  await actions.getByRole("button", { name: "Rename" }).click();
  const chunkName = actions.getByRole("textbox", { name: "Rename Build" });
  await chunkName.fill("Build the portal");
  write = saved(page);
  await chunkName.press("Enter");
  await write;
  await expect(actions.getByRole("heading", { name: "Build the portal" })).toBeVisible();

  // Add one more action straight into the chunk.
  const extra = uid("Write the help page");
  const add = actions.getByRole("textbox", { name: "Add to Build the portal" });
  await add.fill(extra);
  write = saved(page, "POST");
  await add.press("Enter");
  await write;
  await expect(actions.getByRole("textbox", { name: `Title of ${extra}` })).toBeVisible();

  // Row menu: put one action on the milestone.
  await actions.getByRole("button", { name: `More for ${renamed}` }).click();
  await page.getByRole("menuitem", { name: /^Milestone/ }).click();
  write = saved(page);
  await page.getByRole("menuitemradio", { name: "Portal beta live" }).click();
  await write;
  const milestone = page.getByRole("listitem", { name: "Portal beta live" });
  await expect(milestone.getByText("0/1 actions")).toBeVisible();

  // Attach the rest of the chunk in one go.
  await actions.getByRole("button", { name: "Attach chunk to milestone" }).click();
  write = saved(page);
  await actions.getByRole("combobox", { name: "Attach Build the portal to a milestone" }).selectOption(beta.id);
  await write;
  await expect(milestone.getByText("0/3 actions")).toBeVisible();

  // Move one action into a brand-new chunk from its menu.
  await actions.getByRole("button", { name: `More for ${extra}` }).click();
  await page.getByRole("menuitem", { name: /^Move to chunk/ }).click();
  await page.getByRole("textbox", { name: "New chunk name" }).fill("Docs");
  write = saved(page);
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await write;
  await expect(actions.getByRole("heading", { name: "Docs" })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-project-edit.png`, fullPage: true });

  // Finish every action on the milestone: Helm asks before marking it done.
  for (const t of [renamed, staging, extra]) {
    await milestone.getByRole("checkbox", { name: `Mark ${t} complete` }).click();
    await expect(milestone.getByRole("checkbox", { name: `Mark ${t} complete` })).toBeChecked();
  }
  await expect(page.getByText("All actions on Portal beta live are done. Mark the milestone done?")).toBeVisible();
  await expect(milestone.getByRole("checkbox", { name: "Mark Portal beta live done" })).not.toBeChecked();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-milestone-ask.png`, fullPage: true });
  await page.getByRole("button", { name: "Mark done", exact: true }).click();
  await expect(milestone.getByRole("checkbox", { name: "Reopen Portal beta live" })).toBeChecked();
  await expect(milestone.getByRole("button", { name: /All actions done/ })).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-milestone-done.png`, fullPage: true });

  const rows = await call<{ title: string; chunk: string; milestone_id: string | null }>(
    `items?project_id=eq.${project.id}&select=title,chunk,milestone_id&order=created_at`,
  );
  // The two seeded actions share a created_at, so compare without order.
  const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title);
  expect(rows.sort(byTitle)).toEqual([
    { title: renamed, chunk: "Build the portal", milestone_id: beta.id },
    { title: staging, chunk: "Build the portal", milestone_id: beta.id },
    { title: extra, chunk: "Docs", milestone_id: beta.id },
  ].sort(byTitle));

  // Delete from the menu, with the usual Undo toast.
  const spare = uid("Spare action");
  await call("items", { title: spare, chunk: "Docs", project_id: project.id, area_id: project.area_id });
  await page.reload();
  await actions.getByRole("button", { name: `More for ${spare}` }).click();
  await page.getByRole("menuitem", { name: "Delete action" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("Task deleted")).toBeVisible();
  await expect(actions.getByRole("textbox", { name: `Title of ${spare}` })).toHaveCount(0);
});
