import { expect, test } from "@playwright/test";
import { rest, uid } from "./helpers";

// Someday / Maybe (Review step 5) holds only tasks parked there; parking takes them out of the Inbox.
test("Someday / Maybe lists only parked tasks, and Back to Inbox returns one", async ({ page, context }, info) => {
  const call = await rest(context);
  const park = uid("Learn to sail");
  const plain = uid("Unsorted idea");
  await call("items", [{ title: park, someday: true }, { title: plain, someday: false }]);

  await page.goto("/review");
  await page.getByRole("button", { name: /Someday \/ Maybe/ }).click();
  await expect(page.getByRole("heading", { name: /5\. Someday/ })).toBeVisible();
  await expect(page.getByText(park, { exact: true })).toBeVisible();
  await expect(page.getByText(plain, { exact: true })).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-review-someday.png`, fullPage: true });

  await page.goto("/actions?show=nodate");
  await expect(page.getByText(plain, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(park, { exact: true })).toHaveCount(0);
  await page.goto("/review");
  await page.getByRole("button", { name: /Someday \/ Maybe/ }).click();
  const row = page.locator("div.rounded-xl").filter({ has: page.getByText(park, { exact: true }) });
  await row.getByRole("button", { name: "Back to Tasks" }).click();
  await expect(page.getByText(park, { exact: true })).toHaveCount(0);
  await page.goto("/actions?show=nodate");
  await expect(page.getByText(park, { exact: true }).first()).toBeVisible();
});

test("the row menu offers Someday / Maybe", async ({ page, context }, info) => {
  test.skip(info.project.name !== "mac", "The row menu is the Mac interaction; iPhone uses the same list in the swipe sheet");
  const call = await rest(context);
  const title = uid("Read Augustine");
  await call("items", { title });
  await page.goto("/actions?show=nodate");
  await page.getByRole("button", { name: `Move ${title}` }).click();
  await page.getByRole("menuitem", { name: "Someday / Maybe" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Moved to Someday / Maybe" })).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
});
