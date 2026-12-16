import { expect, test, type Page } from "@playwright/test";
import { localToday, rest, shiftDays } from "./helpers";

// Ryan, 2026-12-15: Helm is the hub (no Inbox), Tasks is a Teamwork-style list with date chips and no calendar,
// Capture asks when, and the week is planned on days (Mon to Sun), not time slots.
test("Helm hub, Teamwork-style Tasks, capture asks when, plan the days", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  const day = (n: number) => shiftDays(t, n);
  await call("items?done_at=is.null", { someday: true }, "PATCH"); // other specs' open tasks out of the way
  const areas = await call<{ id: string; name: string }>("areas?select=id,name");
  const area = (name: string) => areas.find((a) => a.name === name)!.id;
  const suffix = `${info.project.name}-${Date.now() % 100000}`;
  const [kitchen] = await call<{ id: string }>("projects", { area_id: area("Family"), title: `Kitchen ${suffix}`, chunk_order: [{ name: "Plan" }, { name: "Demo" }] });
  const add = (title: string, f: Record<string, unknown> = {}) => call<{ id: string }>("items", { title, area_id: area("Family"), ...f });
  await add("Get two counter quotes", { project_id: kitchen.id, chunk: "Demo", due_date: t });
  await add("Pick a demo weekend", { project_id: kitchen.id, chunk: "Demo", due_date: day(-1) });
  await add("Call the plumber", { project_id: kitchen.id, chunk: "Plan", due_date: day(1) });
  await add("Order filters", { area_id: area("General"), due_date: t });
  await add("Look into Roth conversion", { area_id: area("General") });
  await add("Replace porch light", { area_id: area("General") });
  const mobile = info.project.name === "iphone";

  try {
    // The front door and the old Inbox both land on Helm.
    await page.goto("/inbox");
    await expect(page).toHaveURL(/\/helm$/);
    await expect(page.getByRole("heading", { name: "At the Helm", level: 1 })).toBeVisible();
    const stats = page.getByRole("region", { name: "Task Overview" });
    await expect(stats.getByRole("link", { name: /2\s*Due Today/ })).toBeVisible();
    await expect(stats.getByRole("link", { name: /1\s*Past Due/ })).toBeVisible();
    await expect(stats.getByRole("link")).toHaveCount(3); // Due Today, Past Due, Open Tasks (Ryan cut the other two)
    await expect(stats.getByRole("link", { name: "Open Tasks ›" })).toHaveAttribute("href", "/actions");
    // Redesign (2026-12-16): Start the day beside the Life Plan, then Disciplines, then the Daily Review.
    await expect(page.getByRole("region", { name: "Start the day" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Your Life Plan" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Daily Review" }).getByRole("button", { name: /Daily Review/ })).toBeVisible();
    await expect(page.getByRole("region", { name: "Today's top 3" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Not scheduled yet" })).toHaveCount(0);
    // Focus for the Day is kept on today's check-in.
    const focus = page.getByRole("textbox", { name: "Focus for the Day" });
    // Unique per run: an unchanged value is not saved again (the other device project ran first today).
    const focusText = `Ship the proposal ${suffix}`;
    await focus.fill(focusText);
    const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/day_checkins") && r.request().method() === "POST");
    await focus.press("Enter");
    expect((await saved).ok()).toBe(true);
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Focus for the Day" })).toHaveValue(focusText);
    await shot(page, info.project.name, "helm");

    // Tasks (2026-12-16, batches): Past Due lands on Today (overdue included), grouped by project and part on a
    // Mac; on iPhone the same tasks sit in one list under Today's top 3. No calendar on the page.
    await stats.getByRole("link", { name: /Past Due/ }).click();
    await expect(page).toHaveURL(/\/actions$/);
    await expect(page.getByText("Pick a demo weekend", { exact: true })).toBeVisible();
    await expect(page.getByText("Order filters", { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Today's top 3" })).toBeVisible();
    if (!mobile) {
      const group = page.getByRole("region", { name: `Kitchen ${suffix}` });
      await expect(group.getByRole("heading", { name: "Part 2 · Demo" })).toBeVisible();
      await expect(group.getByText("Get two counter quotes", { exact: true })).toBeVisible();
      await expect(group.getByText("Pick a demo weekend", { exact: true })).toBeVisible();
      await expect(page.getByRole("region", { name: "Unbatched" }).getByText("Order filters", { exact: true })).toBeVisible();
      await expect(page.getByText("You're viewing 3 filtered results")).toBeVisible();
    }
    await expect(page.getByText("Call the plumber", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("region", { name: /calendar/i })).toHaveCount(0);
    await shot(page, info.project.name, "tasks");
    await page.goto("/actions?show=week");
    if (new Date(`${t}T12:00:00`).getDay() !== 0) await expect(page.getByText("Call the plumber", { exact: true })).toBeVisible();
    await page.goto("/actions?show=all");
    await expect(page.getByText("Look into Roth conversion", { exact: true })).toBeVisible();

    // Capture asks when; Tomorrow puts it on tomorrow.
    await page.getByRole("button", { name: /Quick Capture|Capture/ }).first().click();
    const capture = page.getByRole("dialog", { name: "Quick Capture" });
    await capture.getByLabel("Task text").fill("Text Sarah the paint colors");
    await expect(capture.getByRole("group", { name: "When?" }).getByRole("button", { name: "No date" })).toHaveAttribute("aria-pressed", "true");
    await capture.getByRole("group", { name: "When?" }).getByRole("button", { name: "Tomorrow" }).click();
    await shot(page, info.project.name, "capture");
    await capture.getByRole("button", { name: /^Save · Tomorrow/ }).click();
    await expect(capture).toHaveCount(0);
    await expect(page.getByText("Text Sarah the paint colors", { exact: true })).toBeVisible();
    const [sarah] = await call<{ due_date: string }>(`items?title=eq.${encodeURIComponent("Text Sarah the paint colors")}&select=due_date`);
    expect(sarah.due_date).toBe(day(1));

    // Week view: Mon to Sun, a task dragged onto a day (Mac).
    await page.getByRole("group", { name: "View" }).getByRole("button", { name: "Week" }).click();
    await expect(page.getByRole("region", { name: "Not scheduled" })).toBeVisible();
    const weekdayName = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" });
    const target = day(1);
    if (!mobile) {
      const sameWeek = new Date(`${t}T12:00:00`).getDay() !== 0; // on a Sunday tomorrow is next week's column
      if (sameWeek) {
        const col = page.getByRole("region", { name: `${weekdayName(target)} ${Number(target.slice(8))}` });
        await page.getByRole("region", { name: "Not scheduled" }).getByText("Look into Roth conversion", { exact: true }).dragTo(col);
        await expect(col.getByText("Look into Roth conversion", { exact: true })).toBeVisible();
        await expect(page.getByRole("region", { name: "Not scheduled" }).getByText("Look into Roth conversion", { exact: true })).toHaveCount(0);
      }
    }
    await expect(page.getByRole("list", { name: `Tasks on ${weekdayName(t)}` }).getByText("Order filters", { exact: true })).toBeVisible();
    await shot(page, info.project.name, "week");

    // Weekly Review: Plan the days is step 9 of 9.
    await page.goto("/review?step=9");
    await expect(page.getByRole("heading", { name: "Plan the days" })).toBeVisible();
    await expect(page.getByText("Step 9 of 9", { exact: true })).toBeVisible();
    await shot(page, info.project.name, "review-days");
  } finally {
    await call(`items?project_id=eq.${kitchen.id}`, {}, "DELETE");
    await call(`items?title=in.("Order filters","Look into Roth conversion","Replace porch light","Text Sarah the paint colors")`, {}, "DELETE");
    await call(`projects?id=eq.${kitchen.id}`, {}, "DELETE");
  }
});

async function shot(page: Page, project: string, name: string) {
  await page.waitForTimeout(300);
  await page.screenshot({ path: `test-results/screens/hub-${project}-${name}.png`, fullPage: true });
}
