import { expect, test } from "@playwright/test";
import { localToday, rest, shiftDays, uid } from "./helpers";

// Today can show another day, so a task planned later can be pulled forward when today's list runs out.

test("browse to another day from Today and pull a task back to today", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  const tomorrow = shiftDays(t, 1);
  const later = shiftDays(t, 2);
  const timed = uid("Daily devotional");
  const anytime = uid("Read chapter 4");
  const farOut = uid("Call the plumber");
  await call("items", [
    { title: timed, due_date: tomorrow, due_time: "06:30:00", est_min: 30 },
    { title: anytime, due_date: tomorrow, due_time: null, est_min: null },
    { title: farOut, due_date: later, due_time: null, est_min: null },
  ]);

  await page.goto("/actions");
  await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: anytime, exact: true })).toHaveCount(0);

  // The arrow steps to tomorrow: its tasks show, today's counts and Today's three step aside.
  await page.getByRole("button", { name: "Show next day" }).click();
  await expect(page.getByRole("heading", { name: "Tomorrow", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: timed, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: anytime, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: farOut, exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Today's three" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Close the day" })).toHaveCount(0);
  if (info.project.name === "mac") await page.screenshot({ path: `test-results/screens/${info.project.name}-today-tomorrow.png` });

  // The title opens a month calendar; picking a day shows that day.
  await page.getByRole("heading", { level: 1 }).getByRole("button").click();
  const cal = page.getByRole("dialog", { name: "Choose a day" });
  await expect(cal).toBeVisible();
  const laterLabel = new Date(`${later}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  // The month may need a step forward when "later" falls in the next month.
  if (!(await cal.getByRole("gridcell", { name: new RegExp(`^${laterLabel}`) }).count())) await cal.getByRole("button", { name: "Next month" }).click();
  await expect(cal.getByRole("gridcell", { name: `${laterLabel}, has tasks` }).first()).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-today-month.png` });
  await cal.getByRole("gridcell", { name: `${laterLabel}, has tasks` }).first().click();
  await expect(cal).toHaveCount(0);
  await expect(page.getByRole("button", { name: farOut, exact: true })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-today-picked-day.png` });

  // Back a day, then "Today" on a task pulls it to today (any time) and it leaves that day's list.
  await page.getByRole("button", { name: "Show previous day" }).click();
  await expect(page.getByRole("heading", { name: "Tomorrow", level: 1 })).toBeVisible();
  if (info.project.name === "iphone") await page.screenshot({ path: `test-results/screens/${info.project.name}-today-tomorrow.png` });
  await page.getByRole("button", { name: `Today for ${timed}` }).click();
  await expect(page.getByRole("button", { name: timed, exact: true })).toHaveCount(0);
  const [row] = await call<{ due_date: string; due_time: string | null }>(`items?title=eq.${encodeURIComponent(timed)}&select=due_date,due_time`);
  expect(row).toEqual({ due_date: t, due_time: null });

  // Back to today: the pulled task is there.
  await page.getByRole("button", { name: "Back to today" }).first().click();
  await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: timed, exact: true })).toBeVisible();
});

test("adding a task while another day is open plans it on that day", async ({ page, context }, info) => {
  test.skip(info.project.name === "iphone", "The quick-add field is Mac only; iPhone uses Capture.");
  const call = await rest(context);
  const title = uid("Order the cake");
  await page.goto("/actions");
  await page.getByRole("button", { name: "Show next day" }).click();
  await page.getByRole("textbox", { name: "Add a task for Tomorrow" }).fill(title);
  await page.getByRole("textbox", { name: "Add a task for Tomorrow" }).press("Enter");
  await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
  const [row] = await call<{ due_date: string }>(`items?title=eq.${encodeURIComponent(title)}&select=due_date`);
  expect(row.due_date).toBe(shiftDays(localToday(), 1));
});
