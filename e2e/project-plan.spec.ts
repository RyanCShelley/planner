import { expect, test, type Page } from "@playwright/test";
import { localToday, makeProject, projectStep, shiftDays, uid } from "./helpers";

// Result-first projects (Ryan's notebook, 2026-12-17): Result -> By when -> Ideas -> Sharpen (Must / Maybe) ->
// Group & order -> Schedule the musts; Maybes come up in Weekly Review. Helm's answers are mocked; everything he
// keeps is saved for real and read back from the database.

type Row = { id: string; title: string; idea: boolean; maybe: boolean; idea_from: string | null; chunk: string | null;
  due_date: string | null; repeat: string; est_min: number | null; source: string | null; notes: string | null;
  spec: { kind?: string; asks?: { field: string }[]; done_when?: string } };

const itemSaved = (page: Page, method = "PATCH") =>
  page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === method && r.ok());

test("plan a project result-first: ideas, sharpen, must or maybe, group, schedule", async ({ page, context }, info) => {
  const { call, project } = await makeProject(context, uid("Consistent Spiritual Growth"));
  const shot = async (name: string) => {
    const size = page.viewportSize()!;
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: size.width, height: Math.max(size.height, height) });
    await page.screenshot({ path: `test-results/screens/${info.project.name}-plan-${name}.png` });
    await page.setViewportSize(size);
  };
  const items = () => call<Row>(`items?project_id=eq.${project.id}&select=*&order=created_at`);

  await page.goto(`/projects/${project.id}`);
  const steps = page.getByRole("navigation", { name: "Plan steps" });
  await expect(steps.getByRole("button", { name: "Result", exact: true })).toHaveAttribute("aria-current", "step");

  // 1. Result and 2. By when.
  const next = page.getByRole("button", { name: "Next: capture ideas →" });
  await expect(next).toBeDisabled();
  const goalSaved = page.waitForResponse((r) => r.url().includes("/rest/v1/goals") && r.request().method() === "PATCH" && r.ok());
  const result = page.getByRole("textbox", { name: "Project goal" });
  await result.fill("I am a man whose spiritual disciplines bring joy in all he is called to do");
  await result.press("Enter");
  await goalSaved;
  const by = shiftDays(localToday(), 70);
  const projectSaved = page.waitForResponse((r) => r.url().includes("/rest/v1/projects") && r.request().method() === "PATCH" && r.ok());
  await page.getByRole("textbox", { name: "By when" }).fill(by);
  await projectSaved;
  await expect(page.getByText("10 weeks from today")).toBeVisible();
  await next.click();

  // 3. Ideas: typed, one per line, plus one Helm found on the web.
  const add = page.getByRole("textbox", { name: "Add an idea" });
  for (const idea of ["Read Acts", "Meet regularly with Chad", "Read happiness book"]) {
    const posted = itemSaved(page, "POST");
    await add.fill(idea);
    await add.press("Enter");
    await posted;
  }
  await page.route("**/api/ai/project/ideas", (route) => route.fulfill({ json: { searched: true, ideas: [
    { title: "Tie the reading to your morning coffee", why: "Habit stacking", source_title: "Atomic Habits", source_url: "https://jamesclear.com/habit-stacking" },
    { title: "Write one line after each reading", why: "SOAP journaling", source_title: null, source_url: null },
  ] } }));
  await page.getByRole("button", { name: "✦ Find ideas with Helm" }).click();
  const found = page.getByLabel("Ideas from Helm");
  await expect(found.getByRole("link", { name: /Atomic Habits/ })).toHaveAttribute("href", "https://jamesclear.com/habit-stacking");
  const took = itemSaved(page, "POST");
  await found.getByRole("button", { name: "Add idea: Tie the reading to your morning coffee" }).click();
  await took;
  await expect(found.getByText("✓ Added")).toBeVisible();
  await expect(page.getByRole("list", { name: "Ideas" }).getByRole("listitem")).toHaveCount(4);
  await shot("1-ideas");
  let rows = await items();
  expect(rows.map((r) => [r.title, r.idea])).toEqual([
    ["Read Acts", true], ["Meet regularly with Chad", true], ["Read happiness book", true], ["Tie the reading to your morning coffee", true],
  ]);
  expect(rows[3].source).toBe("Helm idea");
  expect(rows[3].notes).toBe("Habit stacking\nSource: Atomic Habits https://jamesclear.com/habit-stacking");

  // Ideas stay off Tasks until they are Musts.
  await page.goto("/actions");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await expect(page.getByText("Read happiness book")).toHaveCount(0);
  await page.goto(`/projects/${project.id}`);
  await expect(steps.getByRole("button", { name: "Sharpen", exact: true })).toHaveAttribute("aria-current", "step");

  // 4. Sharpen: Helm rewrites them; gaps come back as questions, never guesses.
  const ideaIds = Object.fromEntries(rows.map((r) => [r.title, r.id]));
  const id = (title: string) => ideaIds[title];
  let sent: { ids: string[] } | null = null;
  await page.route("**/api/ai/project/sharpen-ideas", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ json: { actions: [
      { id: id("Read Acts"), title: "Read one chapter of Acts each weekday morning", kind: "practice", repeat: "weekdays", repeat_days: null,
        at: "06:30", minutes: 20, suggest: "must", spec: { kind: "practice", cue: "my coffee", target_days: 14 } },
      { id: id("Meet regularly with Chad"), title: "Text Chad to set a standing coffee every other Tuesday", kind: "rhythm", repeat: "never",
        repeat_days: null, at: null, minutes: 5, suggest: "must", spec: { kind: "rhythm", how_often: "every other Tuesday",
          asks: [{ field: "for_what", question: "What is the time for?", options: [] }] } },
      { id: id("Read happiness book"), title: "Read the happiness book 10 pages a night", kind: "milestone", repeat: "never", repeat_days: null,
        at: null, minutes: null, suggest: "maybe", spec: { kind: "milestone",
          asks: [{ field: "done_when", question: "Which book?", options: ["The Happiness Hypothesis"] }] } },
    ] } });
  });
  await page.getByRole("button", { name: "✦ Sharpen all 4 with Helm" }).click();
  const acts = page.getByRole("list", { name: "Actions to sharpen" });
  const acts1 = acts.getByRole("listitem", { name: "Action: Read one chapter of Acts each weekday morning" });
  await expect(acts1.getByText("was:")).toBeVisible();
  await expect(acts1.getByRole("button", { name: "Practice · Weekdays · 6:30 AM · 20 min" })).toBeVisible();
  await expect(acts1.getByRole("button", { name: "Routine at 14 days in a row" })).toBeVisible();
  await expect(acts.getByRole("button", { name: "Needs your answer: Which book?" })).toBeVisible();
  expect(sent!.ids).toHaveLength(4);

  const chad = acts.getByRole("listitem", { name: /^Action: Text Chad/ });
  const book = acts.getByRole("listitem", { name: /^Action: Read the happiness book/ });
  await expect(book.getByText("Helm: Maybe")).toBeVisible();
  for (const [row, pick] of [[acts1, "Must"], [chad, "Must"], [book, "Maybe"]] as const) {
    const w = itemSaved(page);
    await row.getByRole("button", { name: pick, exact: true }).click();
    await w;
  }
  // Answer Helm's question in the details: the option fills the slot and the ask goes away.
  await book.getByRole("button", { name: "Needs your answer: Which book?" }).click();
  await book.getByRole("button", { name: "The Happiness Hypothesis" }).click();
  let w = itemSaved(page);
  await book.getByRole("button", { name: "Done", exact: true }).click();
  await w;
  await expect(book.getByRole("button", { name: "Done when: The Happiness Hypothesis" })).toBeVisible();
  // His words come back with one tap.
  const coffee = acts.getByRole("listitem", { name: "Action: Tie the reading to your morning coffee" });
  w = itemSaved(page);
  await coffee.getByRole("button", { name: "Maybe", exact: true }).click();
  await w;
  await shot("2-sharpen");

  rows = await items();
  const actsRow = rows.find((r) => r.id === id("Read Acts"))!;
  expect(actsRow).toMatchObject({ title: "Read one chapter of Acts each weekday morning", idea_from: "Read Acts", idea: false, maybe: false, repeat: "weekdays", est_min: 20 });
  const bookRow = rows.find((r) => r.id === id("Read happiness book"))!;
  expect(bookRow).toMatchObject({ idea: false, maybe: true });
  expect(bookRow.spec.done_when).toBe("The Happiness Hypothesis");
  expect(bookRow.spec.asks ?? []).toEqual([]);

  // 5. Group & order: Helm suggests, he moves one, then saves.
  await page.getByRole("button", { name: "Next: group and order →" }).click();
  await page.route("**/api/ai/project/group", (route) => route.fulfill({ json: { note: "The morning habit carries the rest.", groups: [
    { name: "Daily practice", why: "Everything rides on the morning habit.", ids: [id("Read Acts"), id("Tie the reading to your morning coffee")] },
    { name: "People", why: "Start the rhythm early.", ids: [id("Meet regularly with Chad")] },
    { name: "Study", why: "After Acts is underway.", ids: [id("Read happiness book")] },
  ] } }));
  const groups = page.getByRole("list", { name: "Groups in order" });
  await expect(page.getByLabel("Not grouped yet")).toBeVisible();
  await page.getByRole("button", { name: "✦ Suggest groups" }).click();
  await expect(page.getByText("The morning habit carries the rest.")).toBeVisible();
  await expect(page.getByLabel("Not grouped yet")).toHaveCount(0);
  // Study before People, and the coffee idea moves into Study.
  await groups.getByRole("button", { name: "Move Study earlier" }).click();
  await page.getByLabel("Group for Tie the reading to your morning coffee").selectOption("Study");
  await expect(groups.getByRole("listitem", { name: "Group 2: Study" }).getByText("Tie the reading to your morning coffee")).toBeVisible();
  await shot("3-group");
  const orderSaved = page.waitForResponse((r) => r.url().includes("/rest/v1/projects") && r.request().method() === "PATCH" && r.ok());
  await page.getByRole("button", { name: "Save groups → schedule" }).click();
  await orderSaved;
  const [saved] = await call<{ chunk_order: { name: string; why: string }[] }>(`projects?id=eq.${project.id}&select=chunk_order`);
  expect(saved.chunk_order.map((p) => p.name)).toEqual(["Daily practice", "Study", "People"]);
  rows = await items();
  expect(Object.fromEntries(rows.map((r) => [r.title, r.chunk]))).toMatchObject({
    "Read one chapter of Acts each weekday morning": "Daily practice",
    "Tie the reading to your morning coffee": "Study",
    "Read the happiness book 10 pages a night": "Study",
  });

  // 6. Schedule the musts: dates in order, before the by-when date. Maybes stay undated.
  await expect(steps.getByRole("button", { name: "Schedule", exact: true })).toHaveAttribute("aria-current", "step");
  const todo = page.getByRole("list", { name: "Musts to schedule" });
  await expect(todo.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Suggest dates" }).click();
  await expect(todo.getByLabel(/^Date for Read one chapter/)).not.toHaveValue("");
  await shot("4-schedule");
  await page.getByRole("button", { name: "Schedule 2 musts" }).click();
  await expect(page.getByRole("list", { name: "Musts to schedule" })).toHaveCount(0);
  rows = await items();
  for (const r of rows.filter((x) => !x.maybe)) {
    expect(r.due_date).not.toBeNull();
    expect(r.due_date! > localToday() && r.due_date! <= by).toBe(true);
  }
  for (const r of rows.filter((x) => x.maybe)) expect(r.due_date).toBeNull();
  await expect(page.getByText(/2 Maybes on the shelf/)).toBeVisible();
  await expect(page.getByText("0 of 2 musts done (0%)")).toBeVisible();
  // Every Must has a date now: My plan is one tap away (and where the project opens next time).
  await expect(page.getByRole("button", { name: "See my plan →" })).toBeVisible();

  // Weekly Review > Someday / Maybe: make a Maybe a Must.
  await page.goto("/review?step=5");
  const maybes = page.getByRole("region", { name: "Project maybes" });
  await expect(maybes.getByText("Read the happiness book 10 pages a night")).toBeVisible();
  await shot("5-review-maybes");
  w = itemSaved(page);
  await maybes.getByRole("listitem").filter({ hasText: "Read the happiness book" }).getByRole("button", { name: "Make it a Must" }).click();
  await w;
  rows = await items();
  expect(rows.find((r) => r.id === id("Read happiness book"))!.maybe).toBe(false);

  // Back on the project, the new Must waits to be scheduled.
  await page.goto(`/projects/${project.id}`);
  await projectStep(page, "Schedule");
  await expect(page.getByRole("list", { name: "Musts to schedule" }).getByRole("listitem")).toHaveCount(1);
});

test("a project planned the old way opens on its plan, actions as Musts and Maybes", async ({ page, context }, info) => {
  const { call, project } = await makeProject(context, uid("Faith"), {
    chunk_order: [{ name: "Morning reading and prayer", why: "Everything rides on it" }, { name: "Meet with Chad", why: "Start early" }],
  });
  const goals = await call<{ id: string }>(`goals?project_id=eq.${project.id}&select=id`);
  await call(`goals?id=eq.${goals[0].id}`, { goal: "My 6:30 reading has run 14 days in a row" }, "PATCH");
  await call("items", [
    { title: "Set up the 6:30 Discipline", chunk: "Morning reading and prayer", project_id: project.id, area_id: project.area_id, due_date: localToday(), maybe: false },
    { title: "Text Chad to set the first time", chunk: "Meet with Chad", project_id: project.id, area_id: project.area_id, due_date: null, maybe: false },
    { title: "Monthly check-in", chunk: "Meet with Chad", project_id: project.id, area_id: project.area_id, due_date: null, maybe: true },
  ]);
  await page.goto(`/projects/${project.id}`);
  const steps = page.getByRole("navigation", { name: "Plan steps" });
  await expect(steps.getByRole("button", { name: "Schedule", exact: true })).toHaveAttribute("aria-current", "step");
  // The undated plan action is a Must to schedule; the shelf action is a Maybe.
  await expect(page.getByRole("list", { name: "Musts to schedule" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText(/1 Maybe on the shelf/)).toBeVisible();
  await expect(page.getByRole("textbox", { name: "By when" })).toHaveValue("");
  await page.screenshot({ path: `test-results/screens/${info.project.name}-plan-6-old-project.png`, fullPage: true });

  await projectStep(page, "Group & order");
  const groups = page.getByRole("list", { name: "Groups in order" });
  await expect(groups.getByRole("listitem", { name: "Group 1: Morning reading and prayer" })).toBeVisible();
  await expect(groups.getByRole("listitem", { name: "Group 2: Meet with Chad" }).getByText("Monthly check-in · maybe")).toBeVisible();
});

test("a scheduled project opens on My plan: what, when, how, and tracking", async ({ page, context }, info) => {
  const today = localToday();
  const { call, project, goal } = await makeProject(context, uid("Consistent Spiritual Growth"), {
    start_date: shiftDays(today, -14), finish_date: shiftDays(today, 98),
    chunk_order: [
      { name: "Establish daily routine", why: "", done_when: "Morning routine always includes prayer and study" },
      { name: "Read Scripture", why: "", done_when: "Acts is read with reflections noted", waits_on: ["Establish daily routine"] },
    ],
  });
  await call(`goals?id=eq.${goal.id}`, { goal: "To be a man who seeks after the Lord with joy" }, "PATCH");
  const [disc] = await call<{ id: string }>("disciplines", {
    name: "Lead family worship", area_id: project.area_id, project_id: project.id, icon: "flame", cadence: "daily",
    start_date: shiftDays(today, -10), target_days: 30, sort: 1,
  });
  for (let k = 1; k <= 4; k++) await call("discipline_checks", { discipline_id: disc.id, day: shiftDays(today, -k), status: "done" });
  const base = { project_id: project.id, area_id: project.area_id, idea: false, maybe: false };
  await call("items", [
    { ...base, title: "Lead family worship", chunk: "Establish daily routine", seq: 1, repeat: "daily", est_min: 10, due_date: null, done_at: null,
      spec: { kind: "practice", at: "19:00", cue: "dinner", smallest: "read one Psalm together", discipline_id: disc.id } },
    { ...base, title: "Pick a reading plan", chunk: "Establish daily routine", seq: 2, repeat: "never", est_min: null, due_date: shiftDays(today, -5), done_at: `${shiftDays(today, -5)}T15:00:00Z`, spec: {} },
    { ...base, title: "Finish reading the Book of Acts", chunk: "Read Scripture", seq: 1, repeat: "never", est_min: 30, due_date: today, done_at: null,
      spec: { kind: "milestone", then_next: "plan what to study next" } },
    { ...base, title: "Plan what to study next", chunk: "Read Scripture", seq: 2, repeat: "never", est_min: 30, due_date: shiftDays(today, 9), done_at: null, spec: {} },
    { ...base, title: "Join a men's Bible study", chunk: "Read Scripture", seq: null, repeat: "never", est_min: null, due_date: null, done_at: null, maybe: true, spec: {} },
  ]);

  await page.goto(`/projects/${project.id}`);
  const view = page.getByTestId("plan-view");
  await expect(view).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Plan steps" })).toHaveCount(0);
  const top = page.getByRole("region", { name: "The result" });
  await expect(top.getByText("To be a man who seeks after the Lord with joy")).toBeVisible();
  await expect(top.getByText("1 of 4")).toBeVisible();
  await expect(top.getByText("14 weeks left", { exact: false })).toBeVisible();
  await expect(top.getByText("4 days")).toBeVisible();

  // Up next: dated, open actions, soonest first. The Discipline is tracked by its streak, not listed here.
  const next = page.getByRole("region", { name: "Up next" });
  await expect(next.getByRole("listitem")).toHaveText([/Finish reading the Book of Acts\s*Today/, /Plan what to study next/]);

  // The plan in order: parts with What / When / How / Track.
  const p1 = page.getByRole("group", { name: "Part 1: Establish daily routine" });
  const p2 = page.getByRole("group", { name: "Part 2: Read Scripture" });
  await expect(p1.getByText("Now")).toBeVisible();
  await expect(p1.getByText("Done when: Morning routine always includes prayer and study")).toBeVisible();
  const worship = p1.getByRole("row").filter({ hasText: "Lead family worship" });
  await expect(worship).toContainText("Every day · 7:00 PM");
  await expect(worship).toContainText("10 min · right after dinner · smallest: read one Psalm together");
  await expect(worship).toContainText("4 days streak · goal 30");
  await expect(p1.getByRole("row").filter({ hasText: "Pick a reading plan" })).toContainText("Done");
  await expect(p2.getByText("Starts after Establish daily routine")).toBeVisible();
  await expect(p2.getByRole("row").filter({ hasText: "Finish reading the Book of Acts" })).toContainText("then: plan what to study next");
  await expect(page.getByText("1 maybe on the shelf")).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-plan-7-my-plan.png`, fullPage: true });

  // Track: today's streak square checks the Discipline in; ticking an action marks it done.
  await worship.getByRole("button", { name: "Mark today done for Lead family worship" }).click();
  await expect(worship).toContainText("5 days streak");
  const checks = await call<{ day: string }>(`discipline_checks?discipline_id=eq.${disc.id}&day=eq.${today}&select=day`);
  expect(checks).toHaveLength(1);
  await next.getByRole("checkbox", { name: "Mark Finish reading the Book of Acts done" }).click();
  await expect(top.getByText("2 of 4")).toBeVisible();
  const [acts] = await call<{ done_at: string | null }>(`items?project_id=eq.${project.id}&title=eq.Finish reading the Book of Acts&select=done_at`);
  expect(acts.done_at).not.toBeNull();

  // Edit plan goes back to the steps; See my plan comes back.
  await page.getByRole("button", { name: "✎ Edit plan" }).click();
  await expect(page.getByRole("navigation", { name: "Plan steps" }).getByRole("button", { name: "Schedule", exact: true })).toHaveAttribute("aria-current", "step");
  await page.getByRole("button", { name: "See my plan →" }).click();
  await expect(view).toBeVisible();
});
