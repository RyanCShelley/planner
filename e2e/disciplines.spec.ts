import { expect, test } from "@playwright/test";
import { localToday, rest, shiftDays, uid } from "./helpers";

// Disciplines: practices on repeat, tracked as streaks and kept apart from tasks.

test("add a discipline, check it off from Today, fix past days on the tracker", async ({ page }, info) => {
  const mac = info.project.name === "mac";
  const name = uid("Scripture");
  await page.goto("/disciplines");
  await page.getByRole("button", { name: "New discipline" }).click();
  const sheet = page.getByRole("dialog", { name: "New discipline" });
  await sheet.getByLabel("Name").fill(name);
  await sheet.getByLabel("Area").selectOption({ label: "Faith" });
  await sheet.getByLabel("Smallest version (optional)").fill("One chapter");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  const todayCell = page.getByRole("button", { name: `${name}, Today: not done yet` });
  await expect(todayCell).toBeVisible();

  // Today: one tap checks it off, and it never shows as a task.
  await page.goto("/helm");
  const strip = page.getByRole("region", { name: "Disciplines" });
  const chip = strip.getByRole("button", { name: new RegExp(`^${name}, .*Smallest version: One chapter$`) });
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(chip).toContainText("1 day");
  await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-today-disciplines.png` });

  // The tracker: today is done; tapping yesterday cycles done, excused, clear.
  await page.goto("/disciplines");
  await expect(page.getByRole("button", { name: `${name}, Today: done` })).toBeVisible();
  // The discipline started today, so yesterday shows as before the start.
  const yesterday = (state: string) => page.getByRole("button", { name: `${name}, Yesterday: ${state}` });
  // Yesterday is in the month grid unless today is the 1st (then only the 2-week strip on iPhone has it).
  if (!mac || localToday().slice(8) !== "01") {
    await yesterday("before it started").click();
    await expect(yesterday("done")).toBeVisible();
    const row = mac ? page.locator(`tr[data-discipline="${name}"]`) : page.locator(`section[data-discipline="${name}"]`);
    await expect(row).toContainText("2 day streak");
    await yesterday("done").click();
    await expect(yesterday("excused")).toBeVisible();
    await yesterday("excused").click();
    await expect(yesterday("before it started")).toBeVisible();
  }
  await page.screenshot({ path: `test-results/screens/${info.project.name}-disciplines.png`, fullPage: true });
});

test("a missed day resets the streak and shows the nudge, the detail page shows the month", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  const name = uid("Read");
  const [d] = await call<{ id: string }>("disciplines", { name, cadence: "daily", start_date: shiftDays(t, -6), icon: "book" });
  // Done 6, 5, 4, 3 and 2 days ago; missed yesterday; today still open.
  for (let n = 6; n >= 2; n--) await call("discipline_checks", { discipline_id: d.id, day: shiftDays(t, -n) });

  await page.goto(`/disciplines/${d.id}`);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText("Missed last time · don't miss twice")).toBeVisible();
  await expect(page.getByText("day streak")).toBeVisible();
  await expect(page.locator("text=day streak").locator("..")).toHaveText(/^0\s*day streak$/);
  await expect(page.getByText("best", { exact: true }).locator("..")).toHaveText(/^5\s*best$/);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-discipline-detail.png`, fullPage: true });

  // Checking today starts a new run (1), and the nudge goes away.
  await page.getByRole("button", { name: `${name}, Today: not done yet` }).click();
  await expect(page.locator("text=day streak").locator("..")).toHaveText(/^1\s*day streak$/);
  await expect(page.getByText("Missed last time · don't miss twice")).toHaveCount(0);

  // Edit: switch to set days and archive.
  await page.getByRole("button", { name: "Edit" }).click();
  const sheet = page.getByRole("dialog", { name: "Edit discipline" });
  await sheet.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("This discipline is gone or archived.")).toBeVisible();
});

test("a repeating task moves to Disciplines with its schedule", async ({ page, context }) => {
  const call = await rest(context);
  const t = localToday();
  const title = uid("Dev time");
  await call("items", { title, due_date: t, repeat: "weekdays" });

  await page.goto("/actions?show=today");
  await page.getByRole("button", { name: title, exact: true }).click();
  const card = page.getByRole("dialog", { name: "Task", exact: true });
  await card.getByRole("button", { name: /^Repeats/ }).click();
  await card.getByRole("button", { name: "Make it a discipline" }).click();
  await expect(page.getByText("Moved to Disciplines")).toBeVisible();
  // Gone from the task list (on a weekday it now shows as a discipline check-in instead).
  await expect(page.locator("#today-tasks button:not([aria-pressed])").filter({ hasText: title })).toHaveCount(0);

  const [made] = await call<{ cadence: string; name: string }>(`disciplines?name=eq.${encodeURIComponent(title)}&select=cadence,name`);
  expect(made.cadence).toBe("weekdays");
  // After the Undo window the task is gone for good.
  await expect.poll(async () => (await call(`items?title=eq.${encodeURIComponent(title)}&select=id`)).length, { timeout: 10_000 }).toBe(0);
});
