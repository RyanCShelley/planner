import { expect, test } from "@playwright/test";
import { rest, uid } from "./helpers";

async function newProject(page: import("@playwright/test").Page, title: string) {
  await page.goto("/projects");
  await page.getByRole("button", { name: /^New project in/ }).first().click();
  await page.waitForURL("**/projects/*");
  const titleInput = page.getByLabel("Project title");
  await titleInput.fill(title);
  await titleInput.blur();
  await expect(page.getByRole("heading", { name: "Result" })).toBeVisible();
  return page.url();
}

test("purpose saves as you type, with no Save button", async ({ page }, info) => {
  const url = await newProject(page, uid("Autosave"));
  const why = uid("Because a steady habit beats a burst");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Purpose" }).click();
  await page.keyboard.type(why);
  await expect(page.getByText("✓ Saved").first()).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-purpose-autosaved.png` });

  await page.goto("/projects");
  await page.goto(url);
  await expect(page.getByRole("textbox", { name: "Purpose" })).toContainText(why);

  // The Projects card previews the purpose as plain text, never raw HTML.
  await page.goto("/projects");
  const card = page.getByText(why);
  await expect(card).toBeVisible();
  await expect(card).not.toContainText("<p>");
  await page.screenshot({ path: `test-results/screens/${info.project.name}-projects-purpose-preview.png` });
});

test("leaving the page right after typing keeps the purpose and title", async ({ page, context }) => {
  const url = await newProject(page, uid("Leave fast"));
  const id = new URL(url).pathname.split("/").pop()!;
  const why = uid("Typed and left at once");
  const title = uid("Renamed then left");
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("textbox", { name: "Purpose" }).click();
  await page.keyboard.type(why);
  await page.getByRole("link", { name: /All Projects/ }).click(); // before the typing pause would save
  await page.waitForURL("**/projects");

  const call = await rest(context);
  await expect
    .poll(async () => (await call<{ purpose: string; title: string }>(`projects?id=eq.${id}&select=purpose,title`))[0])
    .toMatchObject({ title, purpose: expect.stringContaining(why) });
});
