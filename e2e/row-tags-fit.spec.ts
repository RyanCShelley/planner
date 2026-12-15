import { expect, test } from "@playwright/test";
import { localToday, makeGoal, uid } from "./helpers";

// Ryan's gym tasks: goal + chunk + "Fortitude · Physical Health" pill used to run past the list column on Mac.
test("a Today row with goal, chunk, area and role tags stays inside the list", async ({ page, context }, info) => {
  const { call, goal } = await makeGoal(context, "Maintain a weight of 200 pounds or less through the new year", {}, "Fortitude");
  const [role] = await call<{ id: string }>("area_roles", { area_id: goal.area_id, name: uid("Physical Health") });
  const title = uid("Block time on the calendar for gym dates and time");
  await call("items", { title, area_id: goal.area_id, goal_id: goal.id, role_id: role.id, chunk: "Gym Schedule Preparation", est_min: 30, due_date: localToday() });

  await page.goto("/actions?show=today");
  const row = page.getByRole("button", { name: title, exact: true });
  await expect(row).toBeVisible();
  const overflow = await row.evaluate((el) => {
    const li = el.closest("li")!;
    const edge = li.getBoundingClientRect().right;
    return Math.max(0, ...[...el.querySelectorAll("*")].map((child) => child.getBoundingClientRect().right - edge));
  });
  await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await row.locator("xpath=ancestor::li[1]").screenshot({ path: `test-results/screens/row-tags/${info.project.name}-row.png` });
  expect(overflow).toBeLessThanOrEqual(1);
});
