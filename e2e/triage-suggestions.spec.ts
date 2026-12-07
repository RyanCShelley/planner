import { expect, test, type Page } from "@playwright/test";
import { makeGoal, makeProject, rest, uid } from "./helpers";

const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

type Row = { id: string; area_id: string | null; project_id: string | null; goal_id: string | null; est_min: number | null };
type Feedback = { title: string; edited: boolean; suggested: Record<string, unknown>; chosen: Record<string, unknown> };

/** Helm (mocked) files every Inbox task under General, 60 min, no project. */
async function organize(page: Page) {
  await page.route("**/api/ai/triage-batch", async (route) => {
    const body = route.request().postDataJSON() as { items: { id: string }[] };
    await route.fulfill({ json: { suggestions: body.items.map((item) => ({ id: item.id, type: "task", area: "General", project: null, est_min: 60, reason: "test" })) } });
  });
  await page.goto("/inbox");
  await page.getByRole("button", { name: "Organize with Helm" }).click();
}

test("a suggestion can be changed before it is applied, and the change is logged for Helm to learn from", async ({ page, context }, info) => {
  const title = uid("Email church music people");
  const { project, call } = await makeProject(context, uid("Sunday music"));
  const [item] = await call<Row>("items", { title });

  await organize(page);
  const row = page.getByTestId("suggestion-row").filter({ hasText: title });
  await expect(row.getByLabel("Area")).toHaveValue(await call<{ id: string }>("areas?name=eq.General&select=id").then(([a]) => a.id));
  await expect(row.getByText("Edited")).toHaveCount(0);

  // Faith, its project, 15 minutes.
  await row.getByLabel("Area").selectOption({ label: "Faith" });
  await row.getByLabel("Project or goal").selectOption(`p:${project.id}`);
  await row.getByLabel("Duration").selectOption("15");
  await expect(row.getByText("Edited")).toBeVisible();
  if (info.project.name === "mac") await page.getByLabel("Helm suggestions").screenshot({ path: "test-results/screens/mac-suggestion-edited.png" });
  else await page.getByLabel("Helm suggestions").screenshot({ path: "test-results/screens/iphone-suggestion-edited.png" });

  await row.getByRole("button", { name: `Apply suggestion for ${title}` }).click();
  await expect(row).toHaveCount(0);

  const [saved] = await call<Row>(`items?id=eq.${item.id}&select=id,area_id,project_id,goal_id,est_min`);
  expect(saved).toMatchObject({ area_id: project.area_id, project_id: project.id, est_min: 15 });
  expect(saved.goal_id).not.toBeNull(); // the project's goal

  const [log] = await call<Feedback>(`triage_feedback?title=eq.${encodeURIComponent(title)}&select=title,edited,suggested,chosen`);
  expect(log.edited).toBe(true);
  expect(log.suggested).toMatchObject({ type: "task", area: "General", target: null, est_min: 60 });
  expect(log.chosen).toMatchObject({ type: "task", area: "Faith", est_min: 15 });
  await noErrors(page);
});

test("a standalone goal can be picked, switching area clears a target that no longer fits, and an untouched Apply logs an approval", async ({ page, context }) => {
  const goalTask = uid("Stretch after run");
  const kept = uid("Pause instantly pay");
  const { goal } = await makeGoal(context, uid("Run a 10k"), {}, "Fortitude");
  const call = await rest(context);
  const [item] = await call<Row>("items", { title: goalTask });
  await call<Row>("items", { title: kept });

  await organize(page);
  const row = page.getByTestId("suggestion-row").filter({ hasText: goalTask });
  await row.getByLabel("Area").selectOption({ label: "Fortitude" });
  await row.getByLabel("Project or goal").selectOption(`g:${goal.id}`);
  // Moving to Family drops the Fortitude goal; moving back lets it be picked again.
  await row.getByLabel("Area").selectOption({ label: "Family" });
  await expect(row.getByLabel("Project or goal")).toHaveValue("");
  await row.getByLabel("Area").selectOption({ label: "Fortitude" });
  await row.getByLabel("Project or goal").selectOption(`g:${goal.id}`);
  await row.getByRole("button", { name: `Apply suggestion for ${goalTask}` }).click();
  await expect(row).toHaveCount(0);
  const [saved] = await call<Row>(`items?id=eq.${item.id}&select=id,area_id,project_id,goal_id,est_min`);
  expect(saved).toMatchObject({ area_id: goal.area_id, project_id: null, goal_id: goal.id, est_min: 60 });

  const keptRow = page.getByTestId("suggestion-row").filter({ hasText: kept });
  await keptRow.getByRole("button", { name: `Apply suggestion for ${kept}` }).click();
  await expect(keptRow).toHaveCount(0);
  // The log is written after the row leaves; wait for it rather than racing it.
  await expect.poll(async () => (await call<Feedback>(`triage_feedback?title=eq.${encodeURIComponent(kept)}&select=title`)).length).toBe(1);
  const [log] = await call<Feedback>(`triage_feedback?title=eq.${encodeURIComponent(kept)}&select=title,edited,suggested,chosen`);
  expect(log.edited).toBe(false);
  expect(log.chosen).toEqual(log.suggested);
  await noErrors(page);
});

test("switching a suggestion to Note hides project and duration and turns the task into a note", async ({ page, context }) => {
  const title = uid("Review this post");
  const call = await rest(context);
  await call<Row>("items", { title });

  await organize(page);
  const row = page.getByTestId("suggestion-row").filter({ hasText: title });
  await row.getByLabel("Type").selectOption("note");
  await expect(row.getByLabel("Project or goal")).toHaveCount(0);
  await expect(row.getByLabel("Duration")).toHaveCount(0);
  await row.getByRole("button", { name: `Apply suggestion for ${title}` }).click();
  await expect(row).toHaveCount(0);
  await expect.poll(async () => (await call(`items?title=eq.${encodeURIComponent(title)}&select=id`)).length).toBe(0);
  await expect.poll(async () => (await call(`notes?title=eq.${encodeURIComponent(title)}&select=id`)).length).toBe(1);
  await noErrors(page);
});
