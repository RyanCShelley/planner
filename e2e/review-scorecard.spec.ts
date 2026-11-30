import { expect, test, type BrowserContext } from "@playwright/test";
import { localToday, makeGoal, makeProject, rest, shiftDays, uid } from "./helpers";

// B8: the weekly review opens on last week's scorecard, the goals that went quiet, and a summary draft.
const longAgo = () => shiftDays(localToday(), -20);

async function finish(context: BrowserContext, itemId: string) {
  const call = await rest(context);
  const [item] = await call<{ updated_at: string }>(`items?id=eq.${itemId}&select=updated_at`);
  await call("rpc/finish_item", { item_id: itemId, expected_update: item.updated_at, next_date: null });
}

test("the scorecard counts each area's actions by goal and role", async ({ page, context }) => {
  const role = uid("Elder");
  const { call, goal } = await makeGoal(context, uid("Read through Romans"), { weekly_target: 3 });
  const [r] = await call<{ id: string }>("area_roles", { area_id: goal.area_id, name: role });
  for (const title of [uid("Read ch 1"), uid("Read ch 2")]) {
    const [item] = await call<{ id: string }>("items", { title, area_id: goal.area_id, goal_id: goal.id, role_id: r.id });
    await finish(context, item.id);
  }
  const [title] = await call<{ goal: string }>(`goals?id=eq.${goal.id}&select=goal`);

  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "1. Last week's scorecard" })).toBeVisible();
  const faith = page.getByRole("list", { name: "Scorecard by area" }).getByRole("listitem", { name: "Faith", exact: true });
  await expect(faith.getByRole("link", { name: `${title.goal} · 2 of 3` })).toBeVisible();
  await expect(faith).toContainText(`As ${role}: 2`);
});

test("idle goals can be kept, shrunk or dropped", async ({ page, context }, info) => {
  const [kept, shrunk, dropped] = ["Learn Greek", "Memorize Psalm 23", "Write hymn"].map((t) => uid(t));
  const { call, goal: k } = await makeGoal(context, kept, { start_date: longAgo() });
  const [s] = await call<{ id: string }>("goals", { area_id: k.area_id, goal: shrunk, start_date: longAgo(), weekly_target: 4 });
  const [d] = await call<{ id: string }>("goals", { area_id: k.area_id, goal: dropped, start_date: longAgo() });
  const projectTitle = uid("Fix the fence");
  const { project } = await makeProject(context, projectTitle, { start_date: longAgo() }, "Family");
  // A goal that moved recently is not idle.
  const recent = uid("Pray daily");
  const { goal: busy } = await makeGoal(context, recent, { start_date: longAgo() });
  const [item] = await call<{ id: string }>("items", { title: uid("Morning prayer"), area_id: busy.area_id, goal_id: busy.id });
  await finish(context, item.id);

  await page.goto("/review");
  const idle = page.getByRole("region", { name: /Quiet for 14\+ days/ });
  await expect(idle.getByRole("listitem", { name: kept })).toContainText("No actions yet · quiet 20 days");
  await expect(idle.getByRole("listitem", { name: recent })).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review-scorecard.png`, fullPage: true });

  // Keep restarts the clock, and it stays gone after a reload.
  const keptSaved = page.waitForResponse((r) => r.url().includes("/rest/v1/goals") && r.request().method() === "PATCH");
  await idle.getByRole("listitem", { name: kept }).getByRole("button", { name: "Keep" }).click();
  expect((await keptSaved).ok()).toBe(true);
  await expect(idle.getByRole("listitem", { name: kept })).toHaveCount(0);

  // Shrink edits the weekly target in place; saving also keeps it.
  await idle.getByRole("listitem", { name: shrunk }).getByRole("button", { name: "Shrink" }).click();
  const form = page.getByRole("form", { name: `Shrink ${shrunk}` });
  await form.getByLabel("Per week").fill("1");
  const shrinkSaved = page.waitForResponse((r) => r.url().includes("/rest/v1/goals") && r.request().method() === "PATCH");
  await form.getByRole("button", { name: "Save" }).click();
  expect((await shrinkSaved).ok()).toBe(true);
  await expect(idle.getByRole("listitem", { name: shrunk })).toHaveCount(0);
  const [after] = await call<{ weekly_target: number }>(`goals?id=eq.${s.id}&select=weekly_target`);
  expect(after.weekly_target).toBe(1);

  // Drop can be undone from the toast.
  await idle.getByRole("listitem", { name: dropped }).getByRole("button", { name: "Drop" }).click();
  await expect(idle.getByRole("listitem", { name: dropped })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(idle.getByRole("listitem", { name: dropped })).toBeVisible();
  await idle.getByRole("listitem", { name: dropped }).getByRole("button", { name: "Drop" }).click();
  await expect(idle.getByRole("listitem", { name: dropped })).toHaveCount(0);
  await expect.poll(async () => (await call<{ status: string }>(`goals?id=eq.${d.id}&select=status`))[0].status).toBe("dropped");

  // A project's goal pauses the project instead.
  await idle.getByRole("listitem", { name: projectTitle }).getByRole("button", { name: "Drop" }).click();
  await expect(page.getByText("Project paused")).toBeVisible();
  await expect.poll(async () => (await call<{ status: string }>(`projects?id=eq.${project.id}&select=status`))[0].status).toBe("paused");

  await page.reload();
  await expect(idle.getByRole("listitem", { name: kept })).toHaveCount(0);
  await expect(idle.getByRole("listitem", { name: projectTitle })).toHaveCount(0);
});

test("the summary is a draft until it is accepted", async ({ page }) => {
  const words = uid("Most effort went to Faith");
  let asked = "";
  await page.route("**/api/ai/ask", async (route) => {
    asked = route.request().postDataJSON().question;
    await route.fulfill({ json: { answer: "A draft from Helm." } });
  });
  await page.goto("/review");
  const summary = page.getByRole("region", { name: "Summary" });
  await summary.getByRole("button", { name: /Draft summary|Redraft/ }).click();
  await expect(summary.getByText("Not saved")).toBeVisible();
  await expect(summary.getByText("A draft from Helm.")).toBeVisible();
  expect(asked).toContain("idle_goals");

  await summary.getByRole("button", { name: "Edit" }).click();
  await summary.getByLabel("Summary draft").fill(words);
  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/reviews") && r.request().method() === "POST");
  await summary.getByRole("button", { name: "Accept" }).click();
  expect((await saved).ok()).toBe(true);
  await expect(summary.getByText("Not saved")).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("region", { name: "Summary" }).getByText(words)).toBeVisible();
});
