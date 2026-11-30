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

  await page.getByPlaceholder(/One action or thought per line/).fill(`${action1}\n${action2}`);
  await page.getByRole("button", { name: /Next: Chunk with Helm/ }).click();
  await expect(page.getByRole("heading", { name: "2. Chunk Related Actions" })).toBeVisible();

  await page.getByRole("button", { name: /Next: Review & Schedule/ }).click();
  await expect(page.getByRole("heading", { name: "3. Review & Schedule" })).toBeVisible();
  await page.getByRole("button", { name: "Schedule to Today" }).click();

  await expect(page.getByText(action1)).toBeVisible();
  await expect(page.getByText(action2)).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-project.png`, fullPage: true });
  await noErrors(page);
});
