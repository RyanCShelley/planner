import { expect, test, type Page } from "@playwright/test";
import { makeProject, uid } from "./helpers";

// Ryan's deck (2026-12-15): Result (define done) -> Parts (Helm interviews, then drafts) -> Order -> Actions.
// Helm's answers are mocked; everything he keeps is saved for real and read back from the database.

const projectSaved = (page: Page) =>
  page.waitForResponse((r) => r.url().includes("/rest/v1/projects") && r.request().method() === "PATCH" && r.ok());

test("break a project down: result, interview, parts, order, actions", async ({ page, context }, info) => {
  const { call, project } = await makeProject(context, uid("Garage workshop"));
  // Grow the window to the page's height rather than fullPage, which paints the fixed sidebar and header mid-page.
  const shot = async (name: string) => {
    const size = page.viewportSize()!;
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: size.width, height: Math.max(size.height, height) });
    await page.screenshot({ path: `test-results/screens/${info.project.name}-bid-${name}.png` });
    await page.setViewportSize(size);
  };

  const asked: Record<string, unknown> = {};
  await page.route("**/api/ai/project/interview", (route) =>
    route.fulfill({ json: { questions: ["What's in the garage now that has to go?", "What's your budget?"] } }));
  await page.route("**/api/ai/project/parts", (route) => {
    asked.parts = route.request().postDataJSON();
    const m = (name: string, done_when: string, why = "") => ({ name, kind: "milestone", done_when, then_next: "next part", why, suggested: [], asks: [] });
    return route.fulfill({ json: { dropped: [], parts: [
      m("Clear it out", "floor empty except the car spot"),
      m("Get rid of the hazards", "paint and the freezer are gone", "You named old paint and a freezer"),
      m("Lay out the space", "a drawn plan"),
      m("Paint the walls", "two coats"),
    ] } });
  });
  await page.route("**/api/ai/project/order", (route) => route.fulfill({ json: {
    note: "Book the pickups while you clear. Lay out the space before you build.",
    parts: [
      { name: "Clear it out", why: "Everything else needs the floor.", waits_on: [] },
      { name: "Get rid of the hazards", why: "Runs alongside; book pickups now.", waits_on: [] },
      { name: "Lay out the space", why: "Measure an empty garage.", waits_on: ["Clear it out"] },
      { name: "Build the bench", why: "Needs the layout.", waits_on: ["Lay out the space"] },
    ],
  } }));
  await page.route("**/api/ai/project/actions", (route) => {
    asked.actions = route.request().postDataJSON();
    return route.fulfill({ json: { actions: [
      { title: "Pull everything onto the driveway", est_min: 60 },
      { title: "Sort into donate / dump / store", est_min: 120 },
    ] } });
  });

  await page.goto(`/projects/${project.id}`);
  const steps = page.getByRole("navigation", { name: "Break it down" });
  await expect(steps.getByRole("button", { name: /Result$/ })).toHaveAttribute("aria-current", "step");

  // 1. Result: define done. Next unlocks once it says more than the title.
  const next = page.getByRole("button", { name: "Next: break it into parts →" });
  await expect(next).toBeDisabled();
  const result = page.getByRole("textbox", { name: "Project goal" });
  await result.fill("Garage works as a workshop: bench, tools on the wall, room for one car");
  const goalSaved = page.waitForResponse((r) => r.url().includes("/rest/v1/goals") && r.request().method() === "PATCH" && r.ok());
  await result.press("Enter");
  await goalSaved;
  await next.click();

  // 2. Parts: Helm interviews, then drafts.
  await page.getByRole("button", { name: "Ask me questions first" }).click();
  await page.getByRole("textbox", { name: "What's in the garage now that has to go?" }).fill("Old paint, bikes, boxes, a broken freezer");
  await page.getByRole("textbox", { name: "What's your budget?" }).fill("About $800");
  await shot("1-interview");
  await page.getByRole("button", { name: "Draft parts" }).click();
  const parts = page.getByRole("list", { name: "Parts" });
  await expect(parts.getByRole("textbox", { name: "Part 4 name" })).toHaveValue("Paint the walls");
  expect(asked.parts).toEqual({ project_id: project.id, answers: [
    { q: "What's in the garage now that has to go?", a: "Old paint, bikes, boxes, a broken freezer" },
    { q: "What's your budget?", a: "About $800" },
  ] });
  await expect(parts.getByText("You named old paint and a freezer")).toBeVisible();
  // Drop one, add one of his own, sharpen a "done when".
  await parts.getByRole("button", { name: "Remove part Paint the walls" }).click();
  await parts.getByRole("textbox", { name: "Add a part" }).fill("Build the bench");
  await parts.getByRole("textbox", { name: "Add a part" }).press("Enter");
  await parts.getByRole("textbox", { name: "Build the bench: Done when" }).fill("bench is up and tools hang on the wall");
  await shot("2-parts");
  let write = projectSaved(page);
  await page.getByRole("button", { name: "Next: put them in order →" }).click();
  await write;

  let [row] = await call<{ brief: unknown; chunk_order: unknown }>(`projects?id=eq.${project.id}&select=brief,chunk_order`);
  expect(row.brief).toEqual((asked.parts as { answers: unknown }).answers);
  const ms = { kind: "milestone", then_next: "next part" };
  expect(row.chunk_order).toEqual([
    { name: "Clear it out", ...ms, done_when: "floor empty except the car spot" },
    { name: "Get rid of the hazards", ...ms, done_when: "paint and the freezer are gone" },
    { name: "Lay out the space", ...ms, done_when: "a drawn plan" },
    { name: "Build the bench", done_when: "bench is up and tools hang on the wall" },
  ]);

  // 3. Order: Helm proposes it on arrival; move one part and approve.
  const order = page.getByRole("list", { name: "Order of parts" });
  await expect(page.getByText("Book the pickups while you clear.")).toBeVisible();
  await expect(order.getByRole("button", { name: "What Build the bench waits on" })).toHaveText("Waits on 3");
  await order.getByRole("button", { name: "Move Get rid of the hazards down" }).click();
  // Lay out the space is now 2nd and still waits on Clear it out (1).
  await expect(order.getByRole("button", { name: "What Lay out the space waits on" })).toHaveText("Waits on 1");
  await shot("3-order");
  write = projectSaved(page);
  await page.getByRole("button", { name: "Use this order →" }).click();
  await write;
  [row] = await call<{ brief: unknown; chunk_order: unknown }>(`projects?id=eq.${project.id}&select=brief,chunk_order`);
  expect(row.chunk_order).toEqual([
    { name: "Clear it out", ...ms, why: "Everything else needs the floor.", done_when: "floor empty except the car spot" },
    { name: "Lay out the space", ...ms, why: "Measure an empty garage.", done_when: "a drawn plan", waits_on: ["Clear it out"] },
    { name: "Get rid of the hazards", ...ms, why: "Runs alongside; book pickups now." , done_when: "paint and the freezer are gone" },
    { name: "Build the bench", why: "Needs the layout.", done_when: "bench is up and tools hang on the wall", waits_on: ["Lay out the space"] },
  ]);

  // 4. Actions: parts in order, empty ones included; Helm suggests actions for the part you're on.
  const plan = page.locator("section").filter({ has: page.getByRole("heading", { name: /^Plan the actions/ }) });
  const clear = plan.getByRole("region", { name: "Clear it out" });
  await expect(clear.getByText("floor empty except the car spot")).toBeVisible();
  await expect(plan.getByRole("region", { name: "Build the bench" }).getByText("Waits on 2")).toBeVisible();
  await clear.getByRole("button", { name: "Suggest actions" }).click();
  expect(asked.actions).toEqual({ project_id: project.id, part: "Clear it out" });
  await clear.getByRole("button", { name: "Add all" }).click();
  await expect(clear.getByRole("textbox", { name: "Title of Sort into donate / dump / store" })).toBeVisible();
  await expect(clear.getByText("Next action")).toBeVisible();
  await expect(clear.getByText("Now", { exact: true })).toBeVisible();
  await shot("4-actions");

  const items = await call<{ title: string; chunk: string; est_min: number; due_date: string | null }>(
    `items?project_id=eq.${project.id}&select=title,chunk,est_min,due_date&order=created_at`);
  expect(items).toEqual([
    { title: "Pull everything onto the driveway", chunk: "Clear it out", est_min: 60, due_date: null },
    { title: "Sort into donate / dump / store", chunk: "Clear it out", est_min: 120, due_date: null },
  ]);

  // Coming back later opens straight on Actions.
  await page.reload();
  await expect(steps.getByRole("button", { name: /Actions$/ })).toHaveAttribute("aria-current", "step");
});

// v2 (Ryan, 2026-12-16): parts were ideas, not plans. His own bar: up at 6:30, the first 30 minutes on reading and
// prayer, a routine after 14 days in a row, Acts inside it, and a defined next step after Acts.
test("Faith: say it first, sharpen the result, typed parts ask instead of guessing, practice becomes a Discipline", async ({ page, context }, info) => {
  const { call, project } = await makeProject(context, uid("Faith"));
  const shot = async (name: string) => {
    const size = page.viewportSize()!;
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: size.width, height: Math.max(size.height, height) });
    await page.screenshot({ path: `test-results/screens/${info.project.name}-bid2-${name}.png` });
    await page.setViewportSize(size);
  };
  const dump = "I want to be a man that seeks joy. Up at 6:30, first 30 minutes are reading and prayer. It's a routine when I've done 14 days in a row. Reading Acts is part of it. Meet with Chad. Joyful practices.";
  const asked: Record<string, unknown> = {};
  await page.route("**/api/ai/project/sharpen", (route) => route.fulfill({ json: {
    result: "My 6:30 reading and prayer has run 14 days in a row, I've finished Acts and know what's next, and Chad and I meet on a set rhythm.",
    measures: ["Days in a row of 6:30 reading", "Acts chapters read", "Chad meetings this month"],
    asks: ["By when?"],
  } }));
  await page.route("**/api/ai/project/parts", (route) => route.fulfill({ json: {
    parts: [
      { name: "Morning reading and prayer", kind: "practice", cadence: "daily", at: "06:30", cue: "right after I get up", minutes: 30, target_days: 14,
        smallest: "One chapter and 5 minutes of prayer", if_slips: "If I'm up late, then before I open email",
        suggested: ["cue", "smallest", "if_slips"], asks: [] },
      { name: "Finish Acts", kind: "milestone", how_much: "1 chapter a day, 28 chapters", done_when: "Acts 28 read", suggested: ["how_much"],
        asks: [{ field: "then_next", question: "What will you read after Acts?", options: ["Romans", "A Gospel", "A reading plan"] }] },
      { name: "Meet with Chad", kind: "rhythm", first_move: "Text Chad to set the first time", suggested: ["first_move"],
        asks: [{ field: "how_often", question: "How often?", options: [] }, { field: "for_what", question: "What is the time for?", options: [] }] },
      { name: "Joyful practices", kind: "open", suggested: [],
        asks: [{ field: "meaning", question: "What 1 or 2 things have actually brought you joy in your faith lately?", options: [] }] },
    ],
    dropped: [{ name: "Track spiritual growth", why: "The streak and the Acts chapters already measure it." }],
  } }));
  await page.route("**/api/ai/project/part", (route) => {
    asked.part = route.request().postDataJSON();
    return route.fulfill({ json: { parts: [
      { name: "Worship on the drive", kind: "practice", cadence: "weekdays", cue: "when I start the car", minutes: 15, target_days: 10, suggested: [], asks: [] },
    ] } });
  });

  await page.goto(`/projects/${project.id}`);
  // 1. Say it first, then Helm sharpens the result into something checkable, with lead measures.
  await page.getByRole("textbox", { name: "Everything about this project" }).fill(dump);
  await page.getByRole("button", { name: "Sharpen my result with Helm" }).click();
  await expect(page.getByText("By when?")).toBeVisible();
  await page.getByRole("button", { name: /Chad meetings this month/ }).click(); // don't keep this one
  await shot("1-result");
  await page.getByRole("button", { name: "Use this result" }).click();
  await expect(page.getByRole("textbox", { name: "Project goal" })).toHaveValue(/run 14 days in a row/);
  await expect(page.getByLabel("Lead measures").getByText("Acts chapters read")).toBeVisible();
  let [row] = await call<{ dump: string; measures: string[] }>(`projects?id=eq.${project.id}&select=dump,measures`);
  expect(row).toEqual({ dump, measures: ["Days in a row of 6:30 reading", "Acts chapters read"] });

  // 2. Typed parts: his numbers kept, guesses never made, gaps asked.
  await page.getByRole("button", { name: "Next: break it into parts →" }).click();
  await page.getByRole("button", { name: "Draft parts" }).click();
  const parts = page.getByRole("list", { name: "Parts" });
  const reading = parts.getByRole("listitem", { name: /Morning reading and prayer/ });
  await expect(reading.getByRole("spinbutton", { name: "Morning reading and prayer: How long" })).toHaveValue("30");
  await expect(reading.getByRole("spinbutton", { name: "Morning reading and prayer: Counts as a routine" })).toHaveValue("14");
  await expect(reading.getByLabel("Morning reading and prayer: time")).toHaveValue("06:30");
  const acts = parts.getByRole("listitem", { name: /Finish Acts/ });
  await expect(acts.getByText("Needs your answer")).toBeVisible();
  await expect(page.getByText("Track spiritual growth")).toBeVisible();
  await expect(page.getByText(/4 questions still need your answer/)).toBeVisible();
  await shot("2-parts");

  // Answer: what comes after Acts (a suggested option), how often with Chad, and what "joyful practices" means.
  await acts.getByRole("button", { name: "Romans" }).click();
  await expect(acts.getByRole("textbox", { name: "Finish Acts: Then next" })).toHaveValue("Romans");
  const chad = parts.getByRole("listitem", { name: /Meet with Chad/ });
  await chad.getByRole("textbox", { name: "Meet with Chad: How often" }).fill("Every other Tuesday, 7 AM");
  await chad.getByRole("button", { name: "Add first move as an action" }).click();
  await expect(chad.getByText("First move added to actions")).toBeVisible();
  const joy = parts.getByRole("listitem", { name: /Joyful practices/ });
  await joy.getByRole("textbox", { name: "What Joyful practices means" }).fill("Worship music on the drive to work");
  await joy.getByRole("button", { name: "Make it a part" }).click();
  await expect(parts.getByRole("textbox", { name: "Part 4 name" })).toHaveValue("Worship on the drive");
  expect(asked.part).toEqual({ project_id: project.id, name: "Joyful practices", answer: "Worship music on the drive to work" });

  // The practice becomes a Discipline with his 14-day bar.
  await reading.getByRole("button", { name: "Make it a Discipline" }).click();
  await expect(reading.getByRole("link", { name: /Discipline · streak goal 14/ })).toBeVisible();
  await shot("3-answered");
  const write = projectSaved(page);
  await page.getByRole("button", { name: "Next: put them in order →" }).click();
  await write;

  const [{ chunk_order: saved }] = await call<{ chunk_order: Record<string, unknown>[] }>(`projects?id=eq.${project.id}&select=chunk_order`);
  const [disc] = await call<{ id: string; name: string; cadence: string; target_days: number; project_id: string; smallest: string }>(
    `disciplines?project_id=eq.${project.id}&select=id,name,cadence,target_days,project_id,smallest`);
  expect(disc).toMatchObject({ name: "Morning reading and prayer", cadence: "daily", target_days: 14, project_id: project.id, smallest: "One chapter and 5 minutes of prayer" });
  expect(saved).toEqual([
    { name: "Morning reading and prayer", kind: "practice", cadence: "daily", at: "06:30", cue: "right after I get up", minutes: 30, target_days: 14,
      smallest: "One chapter and 5 minutes of prayer", if_slips: "If I'm up late, then before I open email", discipline_id: disc.id,
      suggested: ["cue", "smallest", "if_slips"] },
    { name: "Finish Acts", kind: "milestone", how_much: "1 chapter a day, 28 chapters", done_when: "Acts 28 read", then_next: "Romans", suggested: ["how_much"] },
    { name: "Meet with Chad", kind: "rhythm", how_often: "Every other Tuesday, 7 AM", first_move: "Text Chad to set the first time", suggested: ["first_move"],
      asks: [{ field: "for_what", question: "What is the time for?", options: [] }] },
    { name: "Worship on the drive", kind: "practice", cadence: "weekdays", cue: "when I start the car", minutes: 15, target_days: 10 },
  ]);
  const items = await call<{ title: string; chunk: string }>(`items?project_id=eq.${project.id}&select=title,chunk`);
  expect(items).toEqual([{ title: "Text Chad to set the first time", chunk: "Meet with Chad" }]);

  // On the hub, the streak shows his bar: 0 of 14.
  await page.goto("/helm");
  const strip = page.getByRole("region", { name: "Disciplines" });
  // Both widths share one test user, so each run adds one; they all show the bar.
  await expect(strip.getByRole("button", { name: /Morning reading and prayer/ }).first()).toContainText("0/14");
});
