import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";
import { rest, uid } from "./helpers";

// Every AI wait shows the same turning helm wheel, and it holds still under reduced motion.
// (The Inbox "Organize with Helm" banner and the brain-dump chunker were removed on 2026-12-15.)
const wheelAnimation = (page: Page) =>
  page.locator("[data-helm-working]").first().evaluate((el) => getComputedStyle(el).animationName);

/** Holds an AI request open until release() is called, so the waiting state can be checked. */
function hold(reply: (route: Route) => Promise<void>) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  return { handler: async (route: Route) => { await gate; await reply(route); }, release: () => release() };
}

async function groupingWaiting(page: Page, context: BrowserContext) {
  const call = await rest(context);
  await call("items", [{ title: uid("Renew passport") }, { title: uid("Call the bank") }]);
  await page.goto("/review?step=7");
  await page.getByRole("button", { name: "Group the loose ones" }).click();
  const busy = page.getByRole("button", { name: "Grouping…" });
  await expect(busy).toBeDisabled();
  await expect(busy.locator("[data-helm-working]")).toHaveCount(1);
  return busy;
}

test("Batch turns the wheel inside the button while Helm groups", async ({ page, context }, info) => {
  const ai = hold((route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/ai/batch", ai.handler);
  const busy = await groupingWaiting(page, context);
  expect(await wheelAnimation(page)).toBe("helm-wheel");
  await page.screenshot({ path: `test-results/screens/${info.project.name}-helm-working.png` });
  ai.release();
  await expect(busy).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Group the loose ones" })).toBeVisible();
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the wheel holds still", async ({ page, context }) => {
    const ai = hold((route) => route.fulfill({ json: { items: [] } }));
    await page.route("**/api/ai/batch", ai.handler);
    const busy = await groupingWaiting(page, context);
    expect(await wheelAnimation(page)).toBe("none");
    ai.release();
    await expect(busy).toHaveCount(0);
  });
});
