import { expect, test } from "@playwright/test";
import { localToday, mondayOf, rest, shiftDays, uid } from "./helpers";

// The schedule picker: type-ahead plus quick choices, the same everywhere a task gets scheduled.

const inboxRow = (page: import("@playwright/test").Page, title: string) => page.locator("li").filter({ has: page.getByRole("button", { name: title, exact: true }) });

async function openPicker(page: import("@playwright/test").Page, title: string, mobile: boolean) {
  if (mobile) {
    await page.getByRole("button", { name: title, exact: true }).click();
    await page.getByRole("dialog", { name: "Task", exact: true }).getByRole("button", { name: /^Plan/ }).click();
  } else {
    await inboxRow(page, title).hover();
    await page.getByRole("button", { name: `Schedule ${title}`, exact: true }).click();
  }
  await expect(page.getByRole("listbox", { name: "Schedule" })).toBeVisible();
}

test("This week plans a task for the week and says so on the row", async ({ page, context }, info) => {
  const mobile = info.project.name === "iphone";
  const call = await rest(context);
  const title = uid("Renew passport");
  await call("items", { title });
  await page.goto("/actions?show=nodate");

  await openPicker(page, title, mobile);
  const t = localToday();
  await expect(page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^This week W\d+, / })).toBeVisible();
  await expect(page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^Someday/ })).toBeVisible();
  // ASAP and This month were removed on 2026-12-15 (too many ways to set a time).
  await expect(page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^(ASAP|This month)/ })).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-schedule-picker.png` });

  await page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^This week/ }).click();
  if (mobile) await page.getByRole("button", { name: "Save", exact: true }).click();
  // Tasks (2026-12-16) lists every open task under All active, so the saved plan is checked instead.
  await expect.poll(async () => (await call<{ due_window: string | null }>(`items?title=eq.${encodeURIComponent(title)}&select=due_window`))[0].due_window).toBe("week");

  const [row] = await call<{ due_date: string; due_window: string | null }>(`items?title=eq.${encodeURIComponent(title)}&select=due_date,due_window`);
  expect(row).toEqual({ due_date: shiftDays(mondayOf(t), 6), due_window: "week" });

  // Moving it to a day by any route turns the window back into a plain day (database trigger).
  // Monday, not today: on a Sunday, today is the week's own last day and the window rightly stays.
  await call(`items?title=eq.${encodeURIComponent(title)}`, { due_date: mondayOf(t) }, "PATCH");
  const [moved] = await call<{ due_window: string | null }>(`items?title=eq.${encodeURIComponent(title)}&select=due_window`);
  expect(moved.due_window).toBeNull();
});

test("typing a date and time schedules it, and Someday parks a task", async ({ page, context }, info) => {
  const mobile = info.project.name === "iphone";
  const call = await rest(context);
  const timed = uid("Call the dentist");
  const parked = uid("Learn Greek");
  await call("items", [{ title: timed }, { title: parked }]);
  await page.goto("/actions?show=nodate");

  await openPicker(page, timed, mobile);
  const input = page.getByRole("combobox", { name: "Type a date, time or Focus Slot" });
  await input.fill("tomorrow 3pm");
  await expect(page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^Tomorrow · 3pm/ })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-schedule-typed.png` });
  await input.press("Enter");
  if (mobile) await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await call<{ due_time: string | null }>(`items?title=eq.${encodeURIComponent(timed)}&select=due_time`))[0].due_time).toBe("15:00:00");
  const [row] = await call<{ due_date: string; due_time: string }>(`items?title=eq.${encodeURIComponent(timed)}&select=due_date,due_time`);
  expect(row).toEqual({ due_date: shiftDays(localToday(), 1), due_time: "15:00:00" });

  await openPicker(page, parked, mobile);
  await page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^Someday/ }).click();
  if (mobile) await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: parked, exact: true })).toHaveCount(0);
  const [someday] = await call<{ someday: boolean; due_date: string | null }>(`items?title=eq.${encodeURIComponent(parked)}&select=someday,due_date`);
  expect(someday).toEqual({ someday: true, due_date: null });
});
