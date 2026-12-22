import { expect, test } from "@playwright/test";
import { rest, uid } from "./helpers";

async function newProject(page: import("@playwright/test").Page, title: string) {
  await page.goto("/projects");
  await page.getByRole("button", { name: /^New project in/ }).first().click();
  await page.waitForURL("**/projects/*");
  const titleInput = page.getByLabel("Project title");
  await titleInput.fill(title);
  await titleInput.blur();
  await expect(page.getByRole("heading", { name: "Project goal" })).toBeVisible();
  return page.url();
}

// Purpose left the project page on 2026-12-15 (Ryan): the deck's why will come from Values + Life Plan.
test("the project page has no Purpose box or Save button", async ({ page }) => {
  await newProject(page, uid("No purpose box"));
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Purpose" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Purpose" })).toHaveCount(0);
});

test("leaving the page right after typing keeps the title", async ({ page, context }) => {
  const url = await newProject(page, uid("Leave fast"));
  const id = new URL(url).pathname.split("/").pop()!;
  const title = uid("Renamed then left");
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("link", { name: /All Projects/ }).click(); // before the typing pause would save
  await page.waitForURL("**/projects");

  const call = await rest(context);
  await expect.poll(async () => (await call<{ title: string }>(`projects?id=eq.${id}&select=title`))[0]).toMatchObject({ title });
});
