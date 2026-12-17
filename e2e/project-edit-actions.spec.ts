import { expect, test, type Page } from "@playwright/test";
import { makeProject, projectStep, uid } from "./helpers";

const saved = (page: Page, method = "PATCH") =>
  page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === method && r.ok());

// Edit actions, rename and grow chunks, move actions between chunks. Milestones left the project page on 2026-12-15.
test("edit project actions and their chunks", async ({ page, context }, info) => {
  const { call, project } = await makeProject(context, uid("Launch the client portal"));
  const upload = uid("Build upload page");
  const staging = uid("Set up staging");
  await call("items", [
    { title: upload, chunk: "Build", project_id: project.id, area_id: project.area_id },
    { title: staging, chunk: "Build", project_id: project.id, area_id: project.area_id },
  ]);
  await page.goto(`/projects/${project.id}`);
  await projectStep(page, "Schedule");
  const actions = page.locator("section").filter({ has: page.getByRole("heading", { name: /^Schedule the musts/ }) });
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

  // No milestones on the project page any more, so the row menu doesn't offer one.
  await actions.getByRole("button", { name: `More for ${renamed}` }).click();
  await expect(page.getByRole("menuitem", { name: /^Edit title/ })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /^Milestone/ })).toHaveCount(0);
  await page.mouse.click(4, 4); // the menu's backdrop closes it
  await expect(page.getByRole("menuitem", { name: /^Edit title/ })).toHaveCount(0);

  // Move one action into a brand-new chunk from its menu.
  await actions.getByRole("button", { name: `More for ${extra}` }).click();
  await page.getByRole("menuitem", { name: /^Move to part/ }).click();
  await page.getByRole("textbox", { name: "New part name" }).fill("Docs");
  write = saved(page);
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await write;
  await expect(actions.getByRole("heading", { name: "Docs" })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-project-edit.png`, fullPage: true });

  const rows = await call<{ title: string; chunk: string }>(
    `items?project_id=eq.${project.id}&select=title,chunk&order=created_at`,
  );
  // The two seeded actions share a created_at, so compare without order.
  const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title);
  expect(rows.sort(byTitle)).toEqual([
    { title: renamed, chunk: "Build the portal" },
    { title: staging, chunk: "Build the portal" },
    { title: extra, chunk: "Docs" },
  ].sort(byTitle));

  // Delete from the menu, with the usual Undo toast.
  const spare = uid("Spare action");
  await call("items", { title: spare, chunk: "Docs", project_id: project.id, area_id: project.area_id });
  await page.reload();
  await projectStep(page, "Schedule");
  await actions.getByRole("button", { name: `More for ${spare}` }).click();
  await page.getByRole("menuitem", { name: "Delete action" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("Task deleted")).toBeVisible();
  await expect(actions.getByRole("textbox", { name: `Title of ${spare}` })).toHaveCount(0);
});
