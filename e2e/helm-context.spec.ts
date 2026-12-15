import { expect, test, type Page } from "@playwright/test";
import { rest } from "./helpers";

type Ctx = { id: string; kind: string; title: string; body: string; enabled: boolean };

const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);
const shot = (page: Page, project: string, name: string) =>
  page.screenshot({ path: `test-results/screens/${project === "mac" ? "mac" : "iphone"}-${name}.png`, fullPage: true });

test("Ryan writes instructions every Helm AI call reads", async ({ page, context }, info) => {
  const call = await rest(context);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Instructions for Helm" })).toBeVisible();

  const text = `Sunday is for Faith and Family, not work.\nRound time estimates up. (${info.project.name})`;
  const box = page.getByRole("textbox", { name: "Instructions for Helm" });
  await box.fill(text);
  await page.getByRole("button", { name: "Save instructions" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await shot(page, info.project.name, "settings-instructions");

  const rows = await call<Ctx>("helm_context?kind=eq.instructions&select=body");
  expect(rows).toHaveLength(1); // edits update the one row
  expect(rows[0].body).toBe(text);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Instructions for Helm" })).toHaveValue(text);
  await noErrors(page);
});

test("context can be uploaded, pasted, switched off and deleted", async ({ page, context }, info) => {
  const call = await rest(context);
  const title = `Life plan ${info.project.name} ${Date.now().toString(36)}`;
  await page.goto("/settings#context");
  await expect(page.getByRole("heading", { name: "Reference documents", exact: true })).toBeVisible();

  // Upload a Markdown file: it opens for review before it is saved.
  await page.getByLabel("Upload a context file").setInputFiles({
    name: `${title}.md`, mimeType: "text/markdown",
    buffer: Buffer.from("# Life plan\n\nFaith: lead my family in worship.\nFortitude: run a 10k in spring."),
  });
  const draft = page.getByTestId("new-doc");
  await expect(draft.getByLabel("Title")).toHaveValue(title);
  await draft.getByRole("button", { name: "Add to context" }).click();

  // Paste text.
  await page.getByRole("button", { name: "Paste text" }).click();
  await page.getByTestId("new-doc").getByLabel("Title").fill(`Roles ${title}`);
  await page.getByTestId("new-doc").getByLabel("Text").fill("Father, husband, worship leader, founder.");
  await page.getByTestId("new-doc").getByRole("button", { name: "Add to context" }).click();

  const lifePlan = page.getByTestId("context-doc").filter({ hasText: title }).first();
  await expect(lifePlan).toBeVisible();
  await expect(page.getByTestId("context-doc").filter({ hasText: `Roles ${title}` })).toBeVisible();
  await shot(page, info.project.name, "settings-context");

  await lifePlan.getByLabel(`Helm reads ${title}`).uncheck();
  await expect.poll(async () => (await call<Ctx>(`helm_context?title=eq.${encodeURIComponent(title)}&select=enabled`))[0]?.enabled).toBe(false);

  await page.getByTestId("context-doc").filter({ hasText: `Roles ${title}` }).getByRole("button", { name: `Delete Roles ${title}` }).click();
  await expect(page.getByTestId("context-doc").filter({ hasText: `Roles ${title}` })).toHaveCount(0);
  expect(await call<Ctx>(`helm_context?title=eq.${encodeURIComponent(`Roles ${title}`)}`)).toHaveLength(0);
  await noErrors(page);
});
