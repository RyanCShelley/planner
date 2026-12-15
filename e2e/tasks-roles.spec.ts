import { expect, test, type Page } from "@playwright/test";
import { localToday, rest, shiftDays } from "./helpers";

// Phase 4: the Tasks page (Teamwork-style filters, grouped by project and part) and Projects > Roles
// (moving toward or away, role cards, a role's page), on sample data this spec writes and then reads back.
test("tasks by project and part; roles moving toward or away", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  const day = (n: number) => shiftDays(t, n);
  const at = (n: number) => `${day(n)}T16:00:00Z`;
  // Start clean: the shared test user carries other specs' roles, disciplines and open tasks.
  for (const table of ["item_completions", "day_checkins", "discipline_checks", "disciplines", "area_roles"]) await call(`${table}?id=not.is.null`, {}, "DELETE");
  await call("items?done_at=is.null", { someday: true }, "PATCH");
  const areas = await call<{ id: string; name: string }>("areas?select=id,name");
  const area = (name: string) => areas.find((a) => a.name === name)!.id;
  const role = async (name: string, a: string, icon: string) => (await call<{ id: string }>("area_roles", { area_id: area(a), name, icon }))[0].id;
  const husband = await role("Husband", "Family", "🏠");
  const father = await role("Father", "Family", "👨‍👧");
  const elder = await role("Elder", "Faith", "⛪");
  const disciple = await role("Disciple", "Faith", "🙏");
  const athlete = await role("Athlete", "Fortitude", "🏃");

  const suffix = `${info.project.name}-${Date.now() % 100000}`;
  const cabinTitle = `Cabin Renovation ${suffix}`;
  const [cabin] = await call<{ id: string }>("projects", {
    area_id: area("Family"), title: cabinTitle, start_date: day(-40), finish_date: day(70),
    chunk_order: ["Plan", "Demo the kitchen", "Plumbing rough-in", "Cabinets", "Finish"].map((name) => ({ name })),
  });
  await call(`goals?project_id=eq.${cabin.id}`, { goal: "Kitchen usable by March", role_id: husband }, "PATCH"); // each project has its goal
  const [bible] = await call<{ id: string }>("projects", { area_id: area("Faith"), title: `Bible in a year ${suffix}`, start_date: day(-10) });
  await call(`goals?project_id=eq.${bible.id}`, { goal: "Read it all in 2027", role_id: disciple }, "PATCH");
  const task = (title: string, f: Record<string, unknown>) => call<{ id: string }>("items", { title, area_id: area("Family"), role_id: husband, project_id: cabin.id, ...f });
  await task("Measure the kitchen", { chunk: "Plan", done_at: at(-20) });
  await task("Rent a dumpster for the weekend", { chunk: "Demo the kitchen", due_date: day(-3) });
  await task("Get two quotes for cabinet removal", { chunk: "Demo the kitchen", due_date: t, est_min: 45 });
  await task("Call Dave about the shutoff valve", { chunk: "Plumbing rough-in", due_date: day(1) });
  await task("Price PEX vs copper", { chunk: "Plumbing rough-in", due_date: day(2) });
  await call("items", { title: "Plan January reading schedule", area_id: area("Faith"), role_id: disciple, project_id: bible.id, due_date: day(1) });
  await call("items", { title: "Renew car registration", area_id: area("General"), due_date: day(2) });
  await call("items", { title: "Sign up for the Feb 10K", area_id: area("Fortitude"), role_id: athlete, due_date: day(9) });

  // Four weeks back vs the four before: Faith and Disciple rise, Elder goes quiet, Fortitude slips.
  const done = (n: number, a: string, r: string | null, from: number) =>
    Array.from({ length: n }, (_, i) => ({ area_id: area(a), role_id: r, completed_at: at(from - i * 2) }));
  await call("item_completions", [
    ...done(10, "Faith", disciple, -1), ...done(3, "Faith", disciple, -30),
    ...done(1, "Faith", elder, -40), ...done(4, "Faith", elder, -30),
    ...done(7, "Family", husband, 0), ...done(4, "Family", husband, -29),
    ...done(4, "Family", father, -2), ...done(4, "Family", father, -30),
    ...done(3, "Fortitude", athlete, -1), ...done(7, "Fortitude", athlete, -29),
    ...done(5, "Field & Function", null, -1), ...done(5, "Field & Function", null, -29),
  ]);
  const [devotional] = await call<{ id: string }>("disciplines", { name: "Devotional", cadence: "daily", start_date: day(-60), icon: "book", area_id: area("Faith"), role_id: disciple });
  await call("discipline_checks", Array.from({ length: 21 }, (_, i) => ({ discipline_id: devotional.id, day: day(-i - 1), status: "done" })));
  await call("day_checkins", Array.from({ length: 10 }, (_, i) => ({ day: day(-i - 1), area_ratings: { [area("Faith")]: 3, [area("Family")]: 2, [area("Fortitude")]: i % 2 ? 1 : 2 } })));

  try {
    // Tasks (one page with Today as its default filter): This week, grouped by project, then part in the approved order.
    await page.goto("/tasks");
    await expect(page).toHaveURL(/\/actions$/);
    await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
    await expect(page.getByRole("group", { name: "Show" }).getByRole("button", { name: /^Today/ })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: /^This week/ }).click();
    const cabinGroup = page.getByRole("region", { name: cabinTitle });
    await expect(cabinGroup.getByRole("heading", { name: "Part 2 · Demo the kitchen" })).toBeVisible();
    await expect(cabinGroup.getByRole("heading", { name: "Part 3 · Plumbing rough-in" })).toBeVisible();
    await expect(cabinGroup.getByText("Measure the kitchen")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Not in a project" }).getByText("Renew car registration")).toBeVisible();
    await expect(page.getByText("Sign up for the Feb 10K")).toHaveCount(0);
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: /^Overdue 1/ }).click();
    await expect(page.getByText("Rent a dumpster for the weekend")).toBeVisible();
    await expect(page.getByText("Price PEX vs copper")).toHaveCount(0);
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: /^Next 7 days/ }).click();
    await expect(page.getByText("Sign up for the Feb 10K")).toHaveCount(0);
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: /^All/ }).click();
    await expect(page.getByText("Sign up for the Feb 10K")).toBeVisible();
    await page.getByLabel("Filter by role").selectOption({ label: "Husband" });
    await expect(page.getByText("Sign up for the Feb 10K")).toHaveCount(0);
    await page.getByLabel("Filter by role").selectOption({ label: "All roles" });
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: /^This week/ }).click();
    await page.getByText("Get two quotes for cabinet removal").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await shot(page, info.project.name, "tasks");
    await page.keyboard.press("Escape");
    // Today is grouped the same way and includes what's overdue, as in Teamwork.
    await page.getByRole("group", { name: "Show" }).getByRole("button", { name: /^Today/ }).click();
    await expect(page.getByRole("region", { name: cabinTitle }).getByText("Get two quotes for cabinet removal")).toBeVisible();
    await expect(page.getByRole("region", { name: cabinTitle }).getByText("Rent a dumpster for the weekend")).toBeVisible();

    // Roles: core four radar, then roles, with the headline lines.
    await page.goto("/projects");
    await page.getByRole("tab", { name: "Roles" }).click();
    await expect(page).toHaveURL(/tab=roles/);
    const card = page.getByRole("region", { name: "Moving toward or away" });
    await expect(card.getByRole("heading", { name: "Your core four" })).toBeVisible();
    await expect(card.getByRole("img", { name: /^Core four: Faith/ })).toBeVisible();
    await expect(card.getByRole("listitem").filter({ hasText: "Biggest shift" })).toContainText("Faith");
    await expect(card.getByRole("listitem").filter({ hasText: "Moving away" })).toContainText("Fortitude");
    const roles = page.getByRole("list", { name: "Roles" });
    const elderCard = roles.getByRole("listitem").filter({ hasText: "Elder" });
    await expect(elderCard.getByLabel(/^Away/)).toBeVisible();
    await expect(elderCard).toContainText(/Quiet \d+ days/);
    const husbandCard = roles.getByRole("listitem").filter({ hasText: "Husband" });
    await expect(husbandCard).toContainText("Part 2 of 5 · Demo the kitchen");
    await expect(husbandCard.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "20");
    await shot(page, info.project.name, "roles");
    await card.getByRole("button", { name: "Roles", exact: true }).click();
    await expect(card.getByRole("heading", { name: "Your roles" })).toBeVisible();
    await expect(card.getByRole("listitem").filter({ hasText: "Biggest shift" })).toContainText("Disciple");
    await shot(page, info.project.name, "roles-radar");

    // A role's page.
    await husbandCard.getByRole("link", { name: /Husband/ }).first().click();
    await expect(page.getByRole("heading", { name: "Husband", level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Projects, where they stand" })).toContainText("1 of 5 parts done · now on Demo the kitchen");
    await expect(page.getByRole("region", { name: "Open tasks for Husband" }).getByText("Price PEX vs copper")).toBeVisible();
    await shot(page, info.project.name, "role");
  } finally {
    await call(`items?project_id=in.(${cabin.id},${bible.id})`, {}, "DELETE");
    await call("items?title=in.(\"Renew car registration\",\"Sign up for the Feb 10K\")", {}, "DELETE");
    await call(`projects?id=in.(${cabin.id},${bible.id})`, {}, "DELETE");
    for (const table of ["item_completions", "day_checkins", "discipline_checks", "disciplines", "area_roles"]) await call(`${table}?id=not.is.null`, {}, "DELETE");
  }
});

async function shot(page: Page, project: string, name: string) {
  const size = page.viewportSize()!;
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: size.width, height: Math.min(Math.max(size.height, height), 2400) });
  await page.screenshot({ path: `test-results/screens/${project}-${name}.png` });
  await page.setViewportSize(size);
}
