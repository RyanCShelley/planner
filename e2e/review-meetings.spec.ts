import { expect, test, type Page } from "@playwright/test";

// Review steps 5 and 6: only real meetings (the API's `meeting` flag), each with its date and time,
// and a visible confirmation after adding a follow-up or prep task.
const stamp = Date.now().toString(36);
const at = (daysFromNow: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const ev = (id: string, title: string, start: string, meeting: boolean, cal = "Work") => ({
  id: `${cal}:${id}`,
  title,
  start,
  end: start,
  all_day: false,
  calendar_name: cal,
  meeting,
});

async function mockCalendar(page: Page) {
  const haley = at(-2, 10);
  const events = [
    ev("1", `Ryan<>Haley ${stamp}`, haley, true),
    ev("1", `Ryan<>Haley ${stamp}`, haley, true, "Shared"), // same meeting on a second calendar
    ev("2", "Deep", at(-2, 13), false),
    ev("3", "Lunch / Email", at(-1, 12), false),
    ev("4", `Cato <> SMA ${stamp}`, at(2, 14), true),
    ev("5", "Focus", at(2, 9), false),
  ];
  await page.route("**/api/calendar/events**", (route) => route.fulfill({ json: { connected: true, events } }));
}

test("Past Meetings lists only real meetings with dates, and Add Follow-up confirms on screen", async ({ page }, info) => {
  await mockCalendar(page);
  await page.goto("/review");
  await page.getByRole("button", { name: /Past Meetings/ }).click();
  await expect(page.getByRole("heading", { name: /6\. Past Week/ })).toBeVisible();

  const rows = page.getByText(`Ryan<>Haley ${stamp}`);
  await expect(rows).toHaveCount(1);
  await expect(page.getByText("Deep", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Lunch / Email")).toHaveCount(0);
  await expect(page.getByText(`Cato <> SMA ${stamp}`)).toHaveCount(0); // future, belongs to step 6
  await expect(page.getByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d{1,2} · \d{1,2}:\d{2} (AM|PM)$/)).toBeVisible();

  await page.getByRole("button", { name: "+ Add Follow-up" }).click();
  await expect(page.getByRole("link", { name: "✓ Added to Inbox" })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review-past-meetings.png`, fullPage: true });

  await page.getByRole("link", { name: "✓ Added to Inbox" }).click();
  await expect(page.getByText(new RegExp(`Follow up: Ryan<>Haley ${stamp}`))).toBeVisible();
});

test("Upcoming Meetings covers from now on, with dates, and Add Prep Task confirms on screen", async ({ page }, info) => {
  await mockCalendar(page);
  await page.goto("/review");
  await page.getByRole("button", { name: /Upcoming Meetings/ }).click();
  await expect(page.getByRole("heading", { name: /7\. Upcoming/ })).toBeVisible();

  await expect(page.getByText(`Cato <> SMA ${stamp}`)).toBeVisible();
  await expect(page.getByText(`Ryan<>Haley ${stamp}`)).toHaveCount(0);
  await expect(page.getByText("Focus", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d{1,2} · \d{1,2}:\d{2} (AM|PM)$/)).toBeVisible();

  await page.getByRole("button", { name: "+ Add Prep Task" }).click();
  await expect(page.getByRole("link", { name: "✓ Added to Inbox" })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review-upcoming-meetings.png`, fullPage: true });
});
