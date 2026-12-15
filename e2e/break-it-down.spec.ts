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
    return route.fulfill({ json: { parts: [
      { name: "Clear it out", done_when: "floor empty except the car spot", why: "" },
      { name: "Get rid of the hazards", done_when: "paint and the freezer are gone", why: "You named old paint and a freezer" },
      { name: "Lay out the space", done_when: "a drawn plan", why: "" },
      { name: "Paint the walls", done_when: "two coats", why: "" },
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
  await page.getByRole("button", { name: "Interview me" }).click();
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
  await parts.getByRole("textbox", { name: "Part 4 done when" }).fill("bench is up and tools hang on the wall");
  await shot("2-parts");
  let write = projectSaved(page);
  await page.getByRole("button", { name: "Next: put them in order →" }).click();
  await write;

  let [row] = await call<{ brief: unknown; chunk_order: unknown }>(`projects?id=eq.${project.id}&select=brief,chunk_order`);
  expect(row.brief).toEqual((asked.parts as { answers: unknown }).answers);
  expect(row.chunk_order).toEqual([
    { name: "Clear it out", done_when: "floor empty except the car spot" },
    { name: "Get rid of the hazards", done_when: "paint and the freezer are gone" },
    { name: "Lay out the space", done_when: "a drawn plan" },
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
    { name: "Clear it out", why: "Everything else needs the floor.", done_when: "floor empty except the car spot" },
    { name: "Lay out the space", why: "Measure an empty garage.", done_when: "a drawn plan", waits_on: ["Clear it out"] },
    { name: "Get rid of the hazards", why: "Runs alongside; book pickups now." , done_when: "paint and the freezer are gone" },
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
