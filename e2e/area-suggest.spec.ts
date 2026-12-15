import { expect, test, type Page } from "@playwright/test";
import { makeProject, projectStep, rest, uid } from "./helpers";

const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);
type Row = { id: string; area_id: string | null };

/** Helm (mocked) files every task it is asked about under Faith. Records which ids it was asked about. */
async function helmFiles(page: Page, faithId: string) {
  const asked: string[] = [];
  await page.route("**/api/ai/suggest-areas", async (route) => {
    const { ids } = route.request().postDataJSON() as { ids: string[] };
    asked.push(...ids);
    await route.fulfill({ json: { suggestions: ids.map((id) => ({ id, area_id: faithId, area: "Faith" })) } });
  });
  return asked;
}

// Mac: the Today quick-add row. iPhone: Quick Capture (Today has no quick-add row there).
test("a task saved without an area is filed by Helm, and Change moves it", async ({ page, context }, info) => {
  const call = await rest(context);
  const [faith] = await call<{ id: string }>("areas?name=eq.Faith&select=id");
  const asked = await helmFiles(page, faith.id);
  const title = uid("Prep Sunday school lesson");

  if (info.project.name === "mac") {
    await page.goto("/actions?show=today");
    const box = page.getByLabel("Add a task for today");
    await box.fill(title);
    await box.press("Enter");
  } else {
    await page.goto("/actions?show=nodate");
    await page.getByRole("button", { name: "Quick Capture", exact: true }).click();
    const capture = page.getByRole("dialog", { name: "Quick Capture" });
    await capture.getByRole("textbox", { name: "Task text" }).fill(title);
    await capture.getByRole("button", { name: "Save", exact: true }).click();
  }

  await expect(page.getByText("Helm filed it under Faith")).toBeVisible();
  const row = page.getByRole("button", { name: title, exact: true });
  await expect(row.locator("..").getByText("Faith", { exact: true })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/area-suggest/${info.project.name}-filed.png` });
  const [saved] = await call<Row>(`items?title=eq.${encodeURIComponent(title)}&select=id,area_id`);
  expect(saved.area_id).toBe(faith.id);
  expect(asked).toEqual([saved.id]);

  await page.getByRole("button", { name: "Change" }).click();
  const picker = page.getByRole("group", { name: "Change area" });
  await expect(picker.getByRole("button", { name: "No area" })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/area-suggest/${info.project.name}-change.png` });
  const [fortitude] = await call<{ id: string }>("areas?name=eq.Fortitude&select=id");
  await picker.getByRole("button", { name: "Fortitude" }).click();
  await expect(picker).toHaveCount(0);
  await expect.poll(async () => (await call<Row>(`items?id=eq.${saved.id}&select=id,area_id`))[0].area_id).toBe(fortitude.id);
  await expect(row.locator("..").getByText("Fortitude", { exact: true })).toBeVisible();
  await noErrors(page);
});

test("a task saved with an area is left alone", async ({ page, context }) => {
  const call = await rest(context);
  const [faith] = await call<{ id: string }>("areas?name=eq.Faith&select=id");
  const asked = await helmFiles(page, faith.id);
  const { project } = await makeProject(context, uid("Garage"), {}, "Family");

  await page.goto(`/projects/${project.id}`);
  await projectStep(page, "Actions");
  const title = uid("Sweep the floor");
  const box = page.getByLabel(/Add an action/i).first();
  await box.fill(title);
  await box.press("Enter");
  await expect.poll(async () => (await call<Row>(`items?title=eq.${encodeURIComponent(title)}&select=id,area_id`))[0]?.area_id).toBe(project.area_id);
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
});

test("Projects cards fit the screen width", async ({ page, context }, info) => {
  const { project, call } = await makeProject(context, uid("A long project title that has to wrap on a phone"), { purpose: "<p>Because it matters to me and my family over the next year</p>" });
  await call("items", { title: "A very long next action title that used to push the card past the right edge of the screen", project_id: project.id, area_id: project.area_id });
  await page.goto("/projects");
  await expect(page.getByRole("link", { name: /A long project title/ }).first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
  const card = page.getByRole("listitem").filter({ hasText: "A very long next action" }).first();
  const box = await card.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: `test-results/screens/area-suggest/${info.project.name}-projects.png` });
});
