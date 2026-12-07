import { expect, test } from "@playwright/test";
import { localToday, mondayOf, rest, shiftDays, uid } from "./helpers";

// "Next week" means the same thing everywhere: the Mon–Sun week after this one, kept as a week window.
// Once that week arrives the task sits in Today's "This week" section every day, not on one day.

const q = (title: string) => `items?title=eq.${encodeURIComponent(title)}&select=due_date,due_window,due_time,block_id`;

test("Today lists this week's window tasks every day, and Today pulls one onto the day", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  const sunday = shiftDays(mondayOf(t), 6);
  const week = uid("Renew the truck tags");
  const later = uid("Plan the spring garden");
  await call("items", [
    { title: week, due_date: sunday, due_window: "week" },
    { title: later, due_date: shiftDays(sunday, 7), due_window: "week" },
  ]);

  await page.goto("/actions");
  const section = page.getByRole("region", { name: "This week" });
  await expect(section.getByRole("button", { name: week, exact: true })).toBeVisible();
  // Not a task for today (even on the week's Sunday), and next week's window waits for next week.
  await expect(page.getByRole("region", { name: /^(Anytime|Today)$/ }).getByRole("button", { name: week, exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: later, exact: true })).toHaveCount(0);
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-today-this-week.png`, fullPage: true });

  await section.getByRole("button", { name: `Today for ${week}` }).click();
  await expect(section.getByRole("button", { name: week, exact: true })).toHaveCount(0);
  const [row] = await call(q(week));
  expect(row).toMatchObject({ due_date: t, due_window: null });
});

test("Overdue's Next week button plans the whole next week, not next Monday", async ({ page, context }) => {
  const call = await rest(context);
  const t = localToday();
  const title = uid("Return the library books");
  await call("items", { title, due_date: shiftDays(t, -2) });

  await page.goto("/actions");
  await page.getByRole("region", { name: "Overdue" }).getByRole("button", { name: `Next week for ${title}` }).click();
  await expect(page.getByRole("status").filter({ hasText: "Next week" })).toBeVisible();
  const [row] = await call(q(title));
  expect(row).toEqual({ due_date: shiftDays(mondayOf(t), 13), due_window: "week", due_time: null, block_id: null });
});

test("the row menu's Next week is a week window too", async ({ page, context }, info) => {
  test.skip(info.project.name !== "mac", "The row menu is the Mac interaction; iPhone uses the same list in the swipe sheet");
  const call = await rest(context);
  const title = uid("Book the tire rotation");
  await call("items", { title });
  await page.goto("/inbox");
  await page.getByRole("button", { name: `Move ${title}` }).click();
  await page.getByRole("menuitem", { name: "Next week" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Moved to Next week" })).toBeVisible();
  const [row] = await call(q(title));
  expect(row).toMatchObject({ due_date: shiftDays(mondayOf(localToday()), 13), due_window: "week" });
});
