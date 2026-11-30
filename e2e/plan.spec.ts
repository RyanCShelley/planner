import { expect, test, type Page } from "@playwright/test";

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
  await page.getByRole("button", { name: "Schedule to Today" }).click();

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
