import { expect, test, type Page } from "@playwright/test";
import { localToday, rest, shiftDays } from "./helpers";

const uid = (p: string) => `${p} ${Date.now().toString(36)}`;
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
  await expect(page.getByText("Goal Progress")).toBeVisible();

  // No AI key in CI: stand in for the model, and check the whole dump is what gets sent.
  let sent: { text?: string } = {};
  await page.route("**/api/ai/chunk", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: { chunks: [{ title: "Prep", items: [action1, action2] }] } });
  });
  await page.getByPlaceholder(/Helm pulls out the actions/).fill(`${action1}\n${action2}`);
  await page.getByRole("button", { name: /Next: Chunk with Helm/ }).click();
  await expect(page.getByRole("heading", { name: "2. Chunk Related Actions" })).toBeVisible();

  expect(sent.text).toBe(`${action1}\n${action2}`);
  await page.getByRole("button", { name: /Next: Review & Schedule/ }).click();
  await expect(page.getByRole("heading", { name: "3. Review & Schedule" })).toBeVisible();
  await page.getByRole("button", { name: "Schedule actions" }).click();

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
  await expect(page.getByText("Goal Progress")).toBeVisible();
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
            items: ["Keep reading the Didache", "Keep reading Acts", "Read the Apostolic Fathers book", "Compare what the early Christians did"],
          },
          { title: "Books to finish", items: ["Finish Chad's book on joy", "Look at his book on happiness"] },
          { title: "Make it a habit", items: ["Put together a reading plan", "Set up repeating actions in Helm"] },
        ],
      },
    });
  });
  await page.getByPlaceholder(/Helm pulls out the actions/).fill(PARAGRAPH);
  await page.getByRole("button", { name: /Next: Chunk with Helm/ }).click();

  await expect(page.getByRole("heading", { name: "2. Chunk Related Actions" })).toBeVisible();
  expect(sent.text).toBe(PARAGRAPH);
  for (const label of ["Early Church study", "Books to finish", "Make it a habit"]) await expect(page.getByText(label)).toBeVisible();
  await expect(page.getByText("Finish Chad's book on joy")).toBeVisible();
  await expect(page.getByText(PARAGRAPH)).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-chunked.png`, fullPage: true });
  await noErrors(page);
});

test("when Helm can't chunk, the error shows and the dump stays put", async ({ page }, info) => {
  await newProject(page, uid("Chunk error"));
  await page.route("**/api/ai/chunk", (route) =>
    route.fulfill({ status: 502, json: { detail: "Helm couldn't chunk that. Try again." } }),
  );
  const dump = page.getByPlaceholder(/Helm pulls out the actions/);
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
    route.fulfill({ json: { chunks: [{ title: "Physical activity", items: [ride, lift] }, { title: "Reading", items: [read] }] } }),
  );
  await page.getByPlaceholder(/Helm pulls out the actions/).fill(`${ride}, ${lift}, ${read}`);
  await page.getByRole("button", { name: /Next: Chunk with Helm/ }).click();
  await page.getByRole("button", { name: /Next: Review & Schedule/ }).click();
  const call = await rest(context);
  await call("items", { title: uid("Already due today"), due_date: localToday() });

  // Grouped by chunk; each chunk defaults to its own day, so related actions land together.
  const physical = page.getByRole("region", { name: "Physical activity" });
  const reading = page.getByRole("region", { name: "Reading" });
  await expect(physical.getByText(ride)).toBeVisible();
  await expect(physical.getByText(lift)).toBeVisible();
  await expect(reading.getByText(read)).toBeVisible();
  const today = localToday();
  await expect(page.getByLabel(`Date for ${ride}`)).toHaveValue(today);
  await expect(page.getByLabel(`Date for ${read}`)).toHaveValue(shiftDays(today, 1));


  // Moving the whole chunk moves every action in it.
  // How busy the chunk's day already is, in plain words, only when something is there.
  await expect(physical.getByText(/You already have \d+ other tasks? that day/)).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review-day-load.png`, fullPage: true });

  const later = shiftDays(today, 3);
  await page.getByLabel("Date for all of Physical activity").fill(later);
  await expect(page.getByLabel(`Date for ${lift}`)).toHaveValue(later);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review-chunks.png`, fullPage: true });

  await page.getByRole("button", { name: "Schedule actions" }).click();
  await expect(page.getByRole("heading", { name: "1. Brain Dump" })).toBeVisible();

  const saved = await call<{ title: string; chunk: string; due_date: string }>(
    `items?title=in.(${[ride, lift, read].map((t) => `"${t}"`).join(",")})&select=title,chunk,due_date`,
  );
  const byTitle = Object.fromEntries(saved.map((r) => [r.title, r]));
  expect(byTitle[ride]).toMatchObject({ chunk: "Physical activity", due_date: later });
  expect(byTitle[lift]).toMatchObject({ chunk: "Physical activity", due_date: later });
  expect(byTitle[read]).toMatchObject({ chunk: "Reading", due_date: shiftDays(today, 1) });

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
