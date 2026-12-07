import { expect, test } from "@playwright/test";
import { makeProject, uid } from "./helpers";

type Row = { id: string; title: string; must: boolean; maybe: boolean; seq: number | null; chunk: string | null; waits_on: string | null };

// Loom 2026-12-07: "a good recipe out of order gives different results". Helm proposes Must/Maybe and an
// order of operations; Ryan flips, reorders and approves; the project page then reads in that order.
test("sort and sequence a project's plan, then see it in order with Up next", async ({ page, context }, info) => {
  const { call, project, goal } = await makeProject(context, uid("Physical Body"));
  await call(`goals?id=eq.${goal.id}`, { goal: "Maintain 205 lbs while raising energy to 7/10" }, "PATCH");
  const t = { ask: uid("Ask Jen which mornings work"), block: uid("Block gym time"), caliber: uid("Check Caliber nutrition"),
    meal: uid("Pick a meal plan"), scale: uid("Buy a smart scale") };
  const base = { project_id: project.id, area_id: project.area_id };
  const rows = await call<Row>("items", [
    { ...base, title: t.meal, chunk: "Nutrition" },
    { ...base, title: t.caliber, chunk: null },
    { ...base, title: t.block, chunk: "Gym schedule" },
    { ...base, title: t.ask, chunk: "Gym schedule" },
    { ...base, title: t.scale, chunk: null },
  ]);
  const id = (title: string) => rows.find((r) => r.title === title)!.id;

  let calls = 0;
  await page.route("**/api/ai/sequence", async (route) => {
    calls += 1;
    expect(route.request().postDataJSON()).toEqual({ project_id: project.id });
    await route.fulfill({ json: {
      take: "4 of 5 actions move the Result now; the scale can wait.",
      order_note: "Lock in gym time, then fix food once the routine holds.",
      verdicts: [
        { id: id(t.ask), maybe: false, why: "Nothing in Gym schedule can happen without this." },
        { id: id(t.block), maybe: false, why: "Turns intent into real time." },
        { id: id(t.caliber), maybe: false, why: "Free with an app you already pay for." },
        { id: id(t.meal), maybe: false, why: "Holds weight steady." },
        { id: id(t.scale), maybe: true, why: "The bathroom scale already works." },
      ],
      chunks: [
        { name: "Gym schedule", why: "The time has to be real first.", ids: [id(t.ask), id(t.block)] },
        { name: "Nutrition", why: "Once the routine sticks.", ids: [id(t.caliber), id(t.meal)] },
      ],
      waits: [{ id: id(t.block), on: id(t.ask) }, { id: id(t.meal), on: id(t.caliber) }],
    } });
  });

  await page.goto(`/projects/${project.id}`);
  await expect(page.getByRole("heading", { name: "Result" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Purpose" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Massive Action Plan (5)" })).toBeVisible();
  // With actions already in the project, the brain dump waits behind its button.
  await expect(page.getByRole("heading", { name: "1. Brain Dump" })).toHaveCount(0);
  await page.getByRole("link", { name: "Sort & sequence" }).click();

  await expect(page.getByRole("heading", { name: "Sort & sequence the plan" })).toBeVisible();
  await expect(page.getByText("the scale can wait")).toBeVisible();
  expect(calls).toBe(1);
  const scale = page.getByRole("radiogroup", { name: `Must or Maybe: ${t.scale}` });
  await expect(scale.getByRole("radio", { name: "Maybe" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("4 Must · 1 Maybe")).toBeVisible();

  const order = page.getByRole("region", { name: "Order of operations" });
  await expect(order.getByRole("listitem", { name: "Step 1: Gym schedule" })).toBeVisible();
  await expect(order.getByText("Waits on 1.1")).toBeVisible();

  // Moving 1.2 above the action it waits on is flagged; moving it back clears the flag.
  await order.getByRole("button", { name: `Move ${t.block} earlier` }).click();
  await expect(order.getByRole("alert")).toContainText("which it waits on");
  await order.getByRole("button", { name: `Move ${t.block} later` }).click();
  await expect(order.getByRole("alert")).toHaveCount(0);

  // Flip Caliber to Maybe: it leaves the order and its dependent no longer waits on it.
  await page.getByRole("radiogroup", { name: `Must or Maybe: ${t.caliber}` }).getByRole("radio", { name: "Maybe" }).click();
  await expect(page.getByText("3 Must · 2 Maybe")).toBeVisible();
  await expect(order.getByText("Waits on 2.1")).toHaveCount(0);
  // Then put Nutrition first and back again with the arrows.
  await order.getByRole("button", { name: "Move Nutrition earlier" }).click();
  await expect(order.getByRole("listitem", { name: "Step 1: Nutrition" })).toBeVisible();
  await order.getByRole("button", { name: "Move Nutrition later" }).click();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-sequence.png`, fullPage: true });

  await page.getByRole("button", { name: "Approve order" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`));

  const saved = await call<Row>(`items?project_id=eq.${project.id}&select=id,title,must,maybe,seq,chunk,waits_on`);
  const row = (title: string) => saved.find((r) => r.title === title)!;
  expect(row(t.ask)).toMatchObject({ must: true, maybe: false, seq: 1, chunk: "Gym schedule", waits_on: null });
  expect(row(t.block)).toMatchObject({ must: true, seq: 2, waits_on: id(t.ask) });
  expect(row(t.meal)).toMatchObject({ seq: 1, chunk: "Nutrition", waits_on: null });
  expect(row(t.caliber)).toMatchObject({ must: false, maybe: true, seq: null });
  expect(row(t.scale)).toMatchObject({ maybe: true });
  // No dates anywhere.
  const dated = await call(`items?project_id=eq.${project.id}&due_date=not.is.null&select=id`);
  expect(dated).toHaveLength(0);

  // The project page reads in that order: numbered chunks, step numbers, Up next, Waits on, the Maybe shelf.
  const plan = page.getByRole("region", { name: /^Massive Action Plan/ });
  await expect(plan.getByLabel("Step 1.1")).toBeVisible();
  await expect(plan.getByText("Up next")).toHaveCount(1);
  await expect(plan.getByText("Waits on 1.1")).toBeVisible();
  const shelf = plan.getByRole("region", { name: "Maybe shelf" });
  await expect(shelf.getByRole("button", { name: /Maybe shelf \(2\)/ })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-rpm-project.png`, fullPage: true });

  // Finishing 1.1 moves Up next to 1.2 (its prerequisite is done) and clears its Waits on.
  await page.getByRole("checkbox", { name: `Mark ${t.ask} complete` }).click();
  await expect(plan.getByText("Waits on 1.1")).toHaveCount(0);
  const upNextRow = plan.locator("div", { has: page.getByText("Up next") }).filter({ has: page.getByRole("textbox", { name: `Title of ${t.block}` }) });
  await expect(upNextRow.first()).toBeVisible();

  // A Maybe can go back into the plan from the shelf.
  await shelf.getByRole("button", { name: /Maybe shelf/ }).click();
  await shelf.getByRole("button", { name: `More for ${t.scale}` }).click();
  await page.getByRole("menuitem", { name: "Back to the plan" }).click();
  await expect(shelf.getByRole("button", { name: /Maybe shelf \(1\)/ })).toBeVisible();
});
