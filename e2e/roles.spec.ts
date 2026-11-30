import { expect, test, type Page } from "@playwright/test";
import { localToday, makeProject, rest, uid } from "./helpers";

// B7: roles have icons, tasks and goals name a role within their area, and tasks under a goal start with its role.
const taskPanel = (page: Page) => page.getByRole("dialog", { name: "Task", exact: true });
const rowButton = (page: Page, title: string) => page.getByRole("button", { name: title, exact: true });

test("a role gets an icon on its area page, and a task can be given that role", async ({ page, context }, info) => {
  const call = await rest(context);
  const [family] = await call<{ id: string }>("areas?name=eq.Family&select=id");
  const role = uid("Dad");
  const task = uid("Bedtime story");
  await call("items", { title: task, area_id: family.id, due_date: localToday() });

  await page.goto(`/areas/${family.id}`);
  const roles = page.getByRole("region", { name: "Roles" });
  await roles.getByRole("textbox", { name: "New role" }).fill(role);
  await roles.getByRole("button", { name: "+ Add Role" }).click();
  await roles.getByRole("button", { name: `Icon for ${role}` }).click();
  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/area_roles") && r.request().method() === "PATCH");
  await roles.getByRole("group", { name: `Icons for ${role}` }).getByRole("button", { name: "shield" }).click();
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await page.getByRole("region", { name: "Roles" }).getByRole("button", { name: `Icon for ${role}` }).click();
  await expect(page.getByRole("group", { name: `Icons for ${role}` }).getByRole("button", { name: "shield" })).toHaveAttribute("aria-pressed", "true");

  await page.goto("/actions");
  await rowButton(page, task).click();
  const card = taskPanel(page);
  await card.getByRole("button", { name: "Role", exact: true }).click();
  await card.getByRole("group", { name: "Role" }).getByRole("button", { name: role }).click();
  const patched = page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === "PATCH");
  await card.getByRole("button", { name: "Save", exact: true }).click();
  expect((await patched).ok()).toBe(true);
  await page.reload();
  await expect(rowButton(page, task)).toHaveAccessibleDescription(new RegExp(`Family · ${role}`));
  if (info.project.name === "mac") await page.screenshot({ path: "test-results/screens/mac-role-row.png" });

  // The card shows the role, and moving the task to another area clears it.
  await rowButton(page, task).click();
  await expect(taskPanel(page).getByRole("button", { name: `Role: ${role}` })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-role-card.png` });
  await taskPanel(page).getByRole("button", { name: "Area: Family" }).click();
  await taskPanel(page).getByRole("group", { name: "Area" }).getByRole("button", { name: "Faith" }).click();
  await expect(taskPanel(page).getByRole("button", { name: `Role: ${role}` })).toHaveCount(0);
});

test("a project goal's role carries to new tasks in the project", async ({ page, context }) => {
  const call = await rest(context);
  const [family] = await call<{ id: string }>("areas?name=eq.Family&select=id");
  const role = uid("Husband");
  await call("area_roles", { area_id: family.id, name: role });
  const { project } = await makeProject(context, uid("Anniversary trip"), {}, "Family");

  await page.goto(`/projects/${project.id}`);
  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/goals") && r.request().method() === "PATCH");
  await page.getByRole("combobox", { name: "Role" }).selectOption({ label: role });
  expect((await saved).ok()).toBe(true);

  const task = uid("Book the cabin");
  await call("items", { title: task, project_id: project.id, area_id: family.id, due_date: localToday() });
  await page.goto("/actions");
  await expect(rowButton(page, task)).toHaveAccessibleDescription(new RegExp(`Family · ${role}`));
});
