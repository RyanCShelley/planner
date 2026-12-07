import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { localToday, rest, shiftDays } from "./helpers";

const uid = (p: string) => `${p} ${Date.now().toString(36)}`;
/** A planned action as Helm returns it; most mocks only care about the title. */
const act = (title: string, extra: Record<string, unknown> = {}) => ({ title, detail: "", from: "", added: false, est_min: null, ...extra });
/** The action titles in step 2, which are editable inputs. */
const actionTitles = (scope: Page | Locator) => scope.getByLabel("Action", { exact: true }).evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

test("a project can be created, given a title, and run through the 3-step Brain Dump -> Chunk -> Schedule flow", async ({
  page,
}, info) => {
  const title = uid("Cabin Renovation");
  const action1 = uid("Measure deck boards");
  const action2 = uid("Order stain and brushes");

  await page.goto("/projects");
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  await page.getByRole("button", { name: /^New project in/ }).first().click();
  await page.waitForURL("**/projects/*");

  const titleInput = page.getByLabel("Project title");
  await titleInput.fill(title);
  await titleInput.blur();
  await expect(page.getByRole("heading", { name: "Result" })).toBeVisible();

  // No AI key in CI: stand in for the model, and check the whole dump is what gets sent.
  let sent: { text?: string } = {};
  await page.route("**/api/ai/chunk", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: { chunks: [{ title: "Prep", items: [act(action1), act(action2)] }] } });
  });
  await page.getByPlaceholder(/real next actions/).fill(`${action1}\n${action2}`);
  await page.getByRole("button", { name: /Next: Chunk with Helm/ }).click();
  await expect(page.getByRole("heading", { name: "2. Chunk Related Actions" })).toBeVisible();

  expect(sent.text).toBe(`${action1}\n${action2}`);
  await page.getByRole("button", { name: /Next: Review & Schedule/ }).click();
  await expect(page.getByRole("heading", { name: "3. Review & Schedule" })).toBeVisible();
  await page.getByRole("button", { name: /^Save actions/ }).click();

  await expect(page.getByText(action1)).toBeVisible();
  await expect(page.getByText(action2)).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-project.png`, fullPage: true });
  await noErrors(page);
});

// Ryan's 2026-11-30 dump: one long paragraph. It must reach Helm whole and come back as separate, grouped actions.
const PARAGRAPH =
  "So I've started researching the Church Fathers. I've been reading the Didache. I've been reading the Book of Acts. " +
  "I've just got another book on writings of the Apostolic Fathers. Probably need to synchronize those, see what the " +
  "early Christians did. I also need to finish that book on joy from Chad. Maybe look at the other book on happiness " +
  "from the same guy that I have the book on Heaven about. Then I guess I should probably put together a plan, get it " +
  "installed, maybe repeatable habits within Helm so that I actually start to do them.";

async function newProject(page: Page, title: string) {
  await page.goto("/projects");
  await page.getByRole("button", { name: /^New project in/ }).first().click();
  await page.waitForURL("**/projects/*");
  const titleInput = page.getByLabel("Project title");
  await titleInput.fill(title);
  await titleInput.blur();
  await expect(page.getByRole("heading", { name: "Result" })).toBeVisible();
}

test("a paragraph brain dump comes back as separate actions in labeled chunks", async ({ page }, info) => {
  await newProject(page, uid("Church Fathers"));
  let sent: { text?: string } = {};
  await page.route("**/api/ai/chunk", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({
      json: {
        chunks: [
          {
            title: "Early Church study",
            items: ["Keep reading the Didache", "Keep reading Acts", "Read the Apostolic Fathers book", "Compare what the early Christians did"].map((t) => act(t)),
          },
          { title: "Books to finish", items: ["Finish Chad's book on joy", "Look at his book on happiness"].map((t) => act(t)) },
          { title: "Make it a habit", items: ["Put together a reading plan", "Set up repeating actions in Helm"].map((t) => act(t)) },
        ],
      },
    });
  });
  await page.getByPlaceholder(/real next actions/).fill(PARAGRAPH);
  await page.getByRole("button", { name: /Next: Chunk with Helm/ }).click();

  await expect(page.getByRole("heading", { name: "2. Chunk Related Actions" })).toBeVisible();
  expect(sent.text).toBe(PARAGRAPH);
  for (const label of ["Early Church study", "Books to finish", "Make it a habit"]) await expect(page.getByRole("region", { name: label })).toBeVisible();
  expect(await actionTitles(page.getByRole("region", { name: "Books to finish" }))).toEqual(["Finish Chad's book on joy", "Look at his book on happiness"]);
  await expect(page.getByText(PARAGRAPH)).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-chunked.png`, fullPage: true });
  await noErrors(page);
});

test("when Helm can't chunk, the error shows and the dump stays put", async ({ page }, info) => {
  await newProject(page, uid("Chunk error"));
  await page.route("**/api/ai/chunk", (route) =>
    route.fulfill({ status: 502, json: { detail: "Helm couldn't chunk that. Try again." } }),
  );
  const dump = page.getByPlaceholder(/real next actions/);
  await dump.fill(PARAGRAPH);
  await page.getByRole("button", { name: /Next: Chunk with Helm/ }).click();

  await expect(page.getByRole("alert").filter({ hasText: /chunk/ })).toHaveText("Helm couldn't chunk that. Try again.");
  await expect(page.getByRole("heading", { name: "1. Brain Dump" })).toBeVisible();
  await expect(dump).toHaveValue(PARAGRAPH);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-chunk-error.png`, fullPage: true });

  await dump.fill("x".repeat(4001));
  await expect(page.getByText(/Too long for one pass/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Next: Chunk with Helm/ })).toBeDisabled();
});

test("chunks stay visible on Review & Schedule and carry onto the scheduled tasks", async ({ page, context }, info) => {
  await newProject(page, uid("Get stronger"));
  const [ride, lift, read] = [uid("Ride my bike"), uid("Lift weights"), uid("Read a book")];
  await page.route("**/api/ai/chunk", (route) =>
    route.fulfill({ json: { chunks: [{ title: "Physical activity", items: [act(ride), act(lift)] }, { title: "Reading", items: [act(read)] }] } }),
  );
  await page.getByPlaceholder(/real next actions/).fill(`${ride}, ${lift}, ${read}`);
  await page.getByRole("button", { name: /Next: Chunk with Helm/ }).click();
  await page.getByRole("button", { name: /Next: Review & Schedule/ }).click();
  const call = await rest(context);
  await call("items", { title: uid("Already due today"), due_date: localToday() });

  // Grouped by chunk; nothing is dated until Ryan picks a day (Loom, 2026-12-07: actions were cluttering Today).
  const physical = page.getByRole("region", { name: "Physical activity" });
  const reading = page.getByRole("region", { name: "Reading" });
  await expect(physical.getByText(ride)).toBeVisible();
  await expect(physical.getByText(lift)).toBeVisible();
  await expect(reading.getByText(read)).toBeVisible();
  const today = localToday();
  await expect(page.getByLabel(`Date for ${ride}`)).toHaveValue("");
  await expect(page.getByLabel(`Date for ${read}`)).toHaveValue("");
  await expect(physical.getByText(/You already have/)).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review-undated.png`, fullPage: true });

  // Dating the whole chunk dates every action in it, and shows how busy that day already is.
  await page.getByLabel("Date for all of Physical activity").fill(today);
  await expect(page.getByLabel(`Date for ${lift}`)).toHaveValue(today);
  await expect(physical.getByText(/You already have \d+ other tasks? that day/)).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review-day-load.png`, fullPage: true });

  // "No date" undoes it for the chunk; then date the chunk later instead.
  await page.getByRole("button", { name: "Remove the dates in Physical activity" }).click();
  await expect(page.getByLabel(`Date for ${ride}`)).toHaveValue("");
  const later = shiftDays(today, 3);
  await page.getByLabel("Date for all of Physical activity").fill(later);
  await expect(page.getByLabel(`Date for ${lift}`)).toHaveValue(later);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review-chunks.png`, fullPage: true });

  await page.getByRole("button", { name: "Save actions (2 dated)" }).click();
  await expect(page.getByRole("heading", { name: "1. Brain Dump" })).toBeVisible();

  const saved = await call<{ title: string; chunk: string; due_date: string | null }>(
    `items?title=in.(${[ride, lift, read].map((t) => `"${t}"`).join(",")})&select=title,chunk,due_date`,
  );
  const byTitle = Object.fromEntries(saved.map((r) => [r.title, r]));
  expect(byTitle[ride]).toMatchObject({ chunk: "Physical activity", due_date: later });
  expect(byTitle[lift]).toMatchObject({ chunk: "Physical activity", due_date: later });
  expect(byTitle[read]).toMatchObject({ chunk: "Reading", due_date: null });

  // The undated action stays on the project: not on Today, not in the Inbox.
  await page.goto("/inbox");
  await expect(page.getByRole("heading", { name: "Inbox" }).first()).toBeVisible();
  await expect(page.getByText(read)).toHaveCount(0);
  await page.goBack();

  // The project's action list is grouped by chunk too.
  await expect(page.getByRole("heading", { name: "Physical activity", level: 3 })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-project-actions-chunks.png`, fullPage: true });

  // And the chunk shows on the task's row elsewhere (Today, after moving the reading action to today).
  await call(`items?title=eq.${encodeURIComponent(read)}`, { due_date: today }, "PATCH");
  await page.goto("/actions");
  const row = page.locator("li", { hasText: read });
  await expect(row.getByTitle("Chunk: Reading")).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-today-chunk-pill.png`, fullPage: true });
  await noErrors(page);
});

test("Helm expands rough points into defined actions that can be edited, unticked and added to before scheduling", async ({ page, context }, info) => {
  await newProject(page, uid("Church Fathers"));
  const expanded = JSON.parse(readFileSync("e2e/fixtures/church-fathers-expanded.json", "utf8"));
  await page.route("**/api/ai/chunk", (route) => route.fulfill({ json: expanded }));
  await page.getByPlaceholder(/real next actions/).fill(PARAGRAPH);
  await page.getByRole("button", { name: /Next: Chunk with Helm/ }).click();

  // Every action carries its definition, where it came from, and whether Helm worked it out.
  await expect(page.getByText("9 actions, 3 worked out by Helm.", { exact: false })).toBeVisible();
  const compare = page.getByRole("region", { name: "Compare early practice" });
  await expect(compare.getByText("Turns the reading into one picture")).toBeVisible();
  await expect(compare.getByText("Helm added")).toHaveCount(2);
  await expect(compare.getByText("from “synchronize those”")).toBeVisible();
  await expect(page.getByLabel("What Finish Chad's book on joy means")).toHaveValue("Read the remaining chapters. Done = last page read.");
  await page.screenshot({ path: `test-results/screens/${info.project.name}-expand-2-actions.png`, fullPage: true });

  // Edit a title, untick one, remove one, add one of his own.
  const reading = page.getByRole("region", { name: "Early Church reading" });
  await reading.getByLabel("Action", { exact: true }).first().fill("Read chapter 4 of the Didache");
  await page.getByLabel("Keep Decide whether to read his book on happiness next").uncheck();
  await page.getByLabel("Remove Set up a comparison note for the three sources").click();
  const mine = uid("Ask Pastor Dan for a reading list");
  const habit = page.getByRole("region", { name: "Make it a habit" });
  await habit.getByRole("button", { name: "Add action" }).click();
  await page.keyboard.type(mine);
  await expect(page.getByText("8 actions, 2 worked out by Helm.", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: /Next: Review & Schedule/ }).click();
  await expect(page.getByText(/^8 actions, about 4h 15m in all\./)).toBeVisible();
  await expect(page.getByText("Read the remaining chapters. Done = last page read.")).toBeVisible();
  await expect(page.getByText("Decide whether to read his book on happiness next")).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-expand-3-review.png`, fullPage: true });

  await page.getByRole("button", { name: /^Save actions/ }).click();
  await expect(page.getByRole("heading", { name: "1. Brain Dump" })).toBeVisible();
  const call = await rest(context);
  const projectId = new URL(page.url()).pathname.split("/").pop();
  const saved = await call<{ title: string; notes: string | null; est_min: number | null; chunk: string }>(
    `items?project_id=eq.${projectId}&select=title,notes,est_min,chunk&order=created_at`,
  );
  const byTitle = Object.fromEntries(saved.map((r) => [r.title, r]));
  expect(saved).toHaveLength(8);
  expect(byTitle["Read chapter 4 of the Didache"]).toMatchObject({ chunk: "Early Church reading", est_min: 30 });
  expect(byTitle["Finish Chad's book on joy"]).toMatchObject({ notes: "Read the remaining chapters. Done = last page read.", est_min: 60 });
  expect(byTitle[mine]).toMatchObject({ chunk: "Make it a habit", notes: null, est_min: null });
  expect(byTitle["Decide whether to read his book on happiness next"]).toBeUndefined();
  expect(byTitle["Set up a comparison note for the three sources"]).toBeUndefined();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-expand-4-scheduled.png`, fullPage: true });
  await noErrors(page);
});
