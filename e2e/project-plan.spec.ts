import { expect, test, type Page } from "@playwright/test";
import { localToday, makeProject, projectStep, shiftDays, uid } from "./helpers";

// Part 6 Projects: two tabs — Ideas & batches and Timeline — replacing the six steps.
// The goal box holds the result and its date. Helm's AI calls are mocked; everything saved
// is written to Supabase for real and read back from the database.

type Row = {
  id: string;
  title: string;
  idea: boolean;
  maybe: boolean;
  chunk: string | null;
  due_date: string | null;
  done_at: string | null;
  source: string | null;
  notes: string | null;
};

const itemSaved = (page: Page, method = "PATCH") =>
  page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === method && r.ok());

test("plan a project in two tabs: goal, ideas, batches, timeline, and Weekly Review maybes", async ({ page, context }, info) => {
  const { call, project } = await makeProject(context, uid("Code review & ideas"));
  const items = () => call<Row>(`items?project_id=eq.${project.id}&select=*&order=created_at`);

  await page.goto(`/projects/${project.id}`);
  const tabs = page.getByRole("tablist", { name: "Project views" });
  await expect(tabs.getByRole("tab", { name: "Ideas & batches", exact: true })).toHaveAttribute("aria-selected", "true");

  // 1. Goal box holds the result and its by-when date.
  const goalSaved = page.waitForResponse((r) => r.url().includes("/rest/v1/goals") && r.request().method() === "PATCH" && r.ok());
  const result = page.getByRole("textbox", { name: "Project goal" });
  await result.fill("Review the code and capture every idea in one place.");
  await result.press("Enter");
  await goalSaved;

  const by = shiftDays(localToday(), 70);
  const projectSaved = page.waitForResponse((r) => r.url().includes("/rest/v1/projects") && r.request().method() === "PATCH" && r.ok());
  await page.getByRole("textbox", { name: "By when" }).fill(by);
  await projectSaved;
  await expect(page.getByText("10 weeks from today")).toBeVisible();

  // 2. Idea dump: typed ideas plus one Helm found on the web.
  const add = page.getByRole("textbox", { name: "Add an idea" });
  for (const idea of ["Map the planner modules", "Trace task creation", "Refresh empty states"]) {
    const posted = itemSaved(page, "POST");
    await add.fill(idea);
    await add.press("Enter");
    await posted;
  }

  await page.route("**/api/ai/project/ideas", (route) =>
    route.fulfill({
      json: {
        searched: true,
        ideas: [
          {
            title: "Add tests for idea capture",
            why: "Protect the capture flow",
            source_title: "Playwright Best Practices",
            source_url: "https://playwright.dev/docs/best-practices",
          },
        ],
      },
    }),
  );
  await page.getByRole("button", { name: /Find ideas with Helm/ }).click();
  const found = page.getByLabel("Ideas from Helm");
  await expect(found.getByRole("link", { name: /Playwright Best Practices/ })).toHaveAttribute(
    "href",
    "https://playwright.dev/docs/best-practices",
  );
  const took = itemSaved(page, "POST");
  await found.getByRole("button", { name: "Add idea: Add tests for idea capture" }).click();
  await took;
  await expect(found.getByText("✓ Added")).toBeVisible();
  await expect(page.getByRole("list", { name: "Ideas" }).getByRole("listitem")).toHaveCount(4);

  let rows = await items();
  expect(rows.map((r) => [r.title, r.idea])).toEqual([
    ["Map the planner modules", true],
    ["Trace task creation", true],
    ["Refresh empty states", true],
    ["Add tests for idea capture", true],
  ]);
  expect(rows[3].source).toBe("Helm idea");

  // Ideas stay off Tasks until they become Musts.
  await page.goto("/actions");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await expect(page.getByText("Refresh empty states")).toHaveCount(0);

  // 3. Suggest batches, reorder batches, and mark one batch Maybe.
  await page.goto(`/projects/${project.id}`);
  const idByTitle = Object.fromEntries(rows.map((r) => [r.title, r.id]));
  await page.route("**/api/ai/project/group", (route) =>
    route.fulfill({
      json: {
        note: "Start by understanding the code, then protect capture.",
        groups: [
          {
            name: "Understand the code",
            why: "Map before changing",
            ids: [idByTitle["Map the planner modules"], idByTitle["Trace task creation"]],
          },
          {
            name: "Protect capture",
            why: "Lock down the core flow",
            ids: [idByTitle["Add tests for idea capture"]],
          },
          {
            name: "Polish",
            why: "Can wait",
            ids: [idByTitle["Refresh empty states"]],
          },
        ],
      },
    }),
  );

  const grouped = page.waitForResponse((r) => r.url().includes("/rest/v1/projects") && r.request().method() === "PATCH" && r.ok());
  await page.getByRole("button", { name: /Suggest batches/ }).click();
  await grouped;
  await expect(page.getByText("Start by understanding the code, then protect capture.")).toBeVisible();

  const batchList = page.getByRole("list", { name: "Batches" });
  await expect(batchList.getByRole("listitem", { name: "Batch 1: Understand the code" })).toBeVisible();
  await expect(batchList.getByRole("listitem", { name: "Batch 3: Polish" })).toBeVisible();

  // Switch Polish batch to Maybe.
  const maybePatch = itemSaved(page);
  await batchList.getByRole("button", { name: "Polish: Must. Switch priority" }).click();
  await maybePatch;
  await expect(batchList.getByRole("button", { name: "Polish: Maybe. Switch priority" })).toBeVisible();

  // Move Protect capture earlier.
  const reorderPatch = page.waitForResponse((r) => r.url().includes("/rest/v1/projects") && r.request().method() === "PATCH" && r.ok());
  await batchList.getByRole("button", { name: "Move Protect capture earlier" }).click();
  await reorderPatch;
  await page.screenshot({ path: `test-results/screens/${info.project.name}-p6-ideas-batches.png`, fullPage: true });

  const [saved] = await call<{ chunk_order: { name: string }[] }>(`projects?id=eq.${project.id}&select=chunk_order`);
  expect(saved.chunk_order.map((c) => c.name)).toEqual(["Protect capture", "Understand the code", "Polish"]);

  // 4. Switch to Timeline: Visual timeline + Suggest dates + Add all tasks.
  await page.getByRole("button", { name: /Review timeline/ }).click();
  await expect(tabs.getByRole("tab", { name: "Timeline", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Visual timeline" })).toBeVisible();
  await expect(page.getByText(/Polish · 1 idea parked/)).toBeVisible();

  const readyList = page.getByRole("list", { name: "Ready to add" });
  await expect(readyList.getByRole("listitem")).toHaveCount(3);
  await page.getByRole("button", { name: /Suggest dates/ }).click();
  await expect(readyList.getByLabel("Date for Map the planner modules")).not.toHaveValue("");
  await page.screenshot({ path: `test-results/screens/${info.project.name}-p6-timeline.png`, fullPage: true });

  await page.getByRole("button", { name: "Add all 3 tasks" }).click();
  await expect(page.getByRole("list", { name: "Ready to add" })).toHaveCount(0);

  rows = await items();
  for (const r of rows.filter((x) => !x.maybe)) {
    expect(r.due_date).not.toBeNull();
    expect(r.due_date! > localToday() && r.due_date! <= by).toBe(true);
  }
  for (const r of rows.filter((x) => x.maybe)) {
    expect(r.due_date).toBeNull();
  }
  await expect(page.getByText("0 of 3 musts done (0%)")).toBeVisible();

  // 5. Weekly Review > Someday / Maybe: promote the Maybe back to a Must.
  await page.goto("/review?step=5");
  const maybes = page.getByRole("region", { name: "Project maybes" });
  await expect(maybes.getByText("Refresh empty states")).toBeVisible();
  const promoted = itemSaved(page);
  await maybes.getByRole("listitem").filter({ hasText: "Refresh empty states" }).getByRole("button", { name: "Make it a Must" }).click();
  await promoted;
  rows = await items();
  expect(rows.find((r) => r.id === idByTitle["Refresh empty states"])!.maybe).toBe(false);

  // Back on the project: Timeline shows the promoted Must waiting in Ready to add.
  await page.goto(`/projects/${project.id}`);
  await projectStep(page, "Timeline");
  await expect(page.getByRole("list", { name: "Ready to add" }).getByRole("listitem")).toHaveCount(1);
});

test("a scheduled project opens straight on Timeline with progress and task check-off", async ({ page, context }) => {
  const t = localToday();
  const { call, project, goal } = await makeProject(context, uid("Scheduled project"), {
    start_date: shiftDays(t, -7),
    finish_date: shiftDays(t, 28),
    chunk_order: [
      { name: "Understand the code", why: "" },
      { name: "Verify flow", why: "" },
    ],
  });
  await call(`goals?id=eq.${goal.id}`, { goal: "Ship clean project planning" }, "PATCH");
  const base = { project_id: project.id, area_id: project.area_id, idea: false, maybe: false };
  await call("items", [
    { ...base, title: "Audit modules", chunk: "Understand the code", due_date: shiftDays(t, -2), done_at: `${shiftDays(t, -2)}T15:00:00Z` },
    { ...base, title: "Test capture flow", chunk: "Verify flow", due_date: t, done_at: null },
  ]);

  await page.goto(`/projects/${project.id}`);
  const tabs = page.getByRole("tablist", { name: "Project views" });
  await expect(tabs.getByRole("tab", { name: "Timeline", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("1 of 2 musts done (50%)")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Visual timeline" })).toBeVisible();

  await page.getByRole("checkbox", { name: "Mark Test capture flow complete" }).click();
  await expect(page.getByText("2 of 2 musts done (100%)")).toBeVisible();
});
