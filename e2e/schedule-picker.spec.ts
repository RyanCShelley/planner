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

test("This week plans a task for the week, says so on the row, and leaves the Inbox", async ({ page, context }, info) => {
  const mobile = info.project.name === "iphone";
  const call = await rest(context);
  const title = uid("Renew passport");
  await call("items", { title });
  await page.goto("/inbox");

  await openPicker(page, title, mobile);
  const t = localToday();
  await expect(page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^This week W\d+, / })).toBeVisible();
  await expect(page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^Someday/ })).toBeVisible();
  await expect(page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^ASAP/ })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-schedule-picker.png` });

  await page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^This week/ }).click();
  if (mobile) await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: title, exact: true })).toHaveCount(0);

  const [row] = await call<{ due_date: string; due_window: string | null }>(`items?title=eq.${encodeURIComponent(title)}&select=due_date,due_window`);
  expect(row).toEqual({ due_date: shiftDays(mondayOf(t), 6), due_window: "week" });

  // Moving it to a day by any route turns the window back into a plain day (database trigger).
  // (A Tuesday: on a Sunday, "today" is the week's own last day and the window would rightly stay.)
  await call(`items?title=eq.${encodeURIComponent(title)}`, { due_date: shiftDays(mondayOf(t), 1) }, "PATCH");
  const [moved] = await call<{ due_window: string | null }>(`items?title=eq.${encodeURIComponent(title)}&select=due_window`);
  expect(moved.due_window).toBeNull();
});

test("typing a date and time schedules it, and Someday parks a task", async ({ page, context }, info) => {
  const mobile = info.project.name === "iphone";
  const call = await rest(context);
  const timed = uid("Call the dentist");
  const parked = uid("Learn Greek");
  await call("items", [{ title: timed }, { title: parked }]);
  await page.goto("/inbox");

  await openPicker(page, timed, mobile);
  const input = page.getByRole("combobox", { name: "Type a date, time or Focus Slot" });
  await input.fill("tomorrow 3pm");
  await expect(page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^Tomorrow · 3pm/ })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-schedule-typed.png` });
  await input.press("Enter");
  if (mobile) await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: timed, exact: true })).toHaveCount(0);
  const [row] = await call<{ due_date: string; due_time: string }>(`items?title=eq.${encodeURIComponent(timed)}&select=due_date,due_time`);
  expect(row).toEqual({ due_date: shiftDays(localToday(), 1), due_time: "15:00:00" });

  await openPicker(page, parked, mobile);
  await page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^Someday/ }).click();
  if (mobile) await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: parked, exact: true })).toHaveCount(0);
  const [someday] = await call<{ someday: boolean; due_date: string | null }>(`items?title=eq.${encodeURIComponent(parked)}&select=someday,due_date`);
  expect(someday).toEqual({ someday: true, due_date: null });
});

test("ASAP puts the task in the next Focus Slot today", async ({ page, context }, info) => {
  test.skip(info.project.name !== "mac", "Same picker on iPhone; covered by the other tests there");
  const call = await rest(context);
  const title = uid("Draft the abstract");
  const slot = uid("Deep work");
  const t = localToday();
  await call("items", { title });
  // Other specs leave slots on today (e.g. 3 PM); before they end, ASAP would rightly pick them. Move them off today.
  await call(`blocks?date=eq.${t}`, { date: shiftDays(t, 1) }, "PATCH");
  const [block] = await call<{ id: string }>("blocks", { date: t, name: slot, part_of_day: "evening", length_min: 60, start_time: "23:00:00" });
  await page.goto("/inbox");
  await openPicker(page, title, false);
  await expect(page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: new RegExp(`^ASAP ${slot}`) })).toBeVisible();
  await page.getByRole("listbox", { name: "Schedule" }).getByRole("option", { name: /^ASAP/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Moved to Today" })).toBeVisible();
  const [row] = await call<{ block_id: string; due_date: string }>(`items?title=eq.${encodeURIComponent(title)}&select=block_id,due_date`);
  expect(row).toEqual({ block_id: block.id, due_date: t });
});
