import { expect, test, type Page, type Route } from "@playwright/test";
import { uid } from "./helpers";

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

async function findSimilarWaiting(page: Page) {
  const capture = page.getByRole("dialog", { name: "Quick Capture" });
  await page.goto("/inbox");
  for (const title of [uid("Renew passport"), uid("Get passport renewed")]) {
    await page.getByRole("button", { name: "Quick Capture", exact: true }).click();
    await capture.getByRole("textbox", { name: "Task text" }).fill(title);
    await capture.getByRole("button", { name: "Save to Inbox" }).click();
    await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
  }
  await page.goto("/review");
  await page.getByRole("button", { name: /Process Inbox/ }).click();
  await page.getByRole("button", { name: "Find similar" }).click();
  const busy = page.getByRole("button", { name: "Looking…" });
  await expect(busy).toBeDisabled();
  await expect(busy.locator("[data-helm-working]")).toHaveCount(1);
  return busy;
}

test("Find similar turns the wheel inside the button while Helm works", async ({ page }, info) => {
  const ai = hold((route) => route.fulfill({ json: { groups: [] } }));
  await page.route("**/api/ai/similar", ai.handler);
  const busy = await findSimilarWaiting(page);
  expect(await wheelAnimation(page)).toBe("helm-wheel");
  await page.screenshot({ path: `test-results/screens/${info.project.name}-helm-working.png` });
  ai.release();
  await expect(busy).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Find similar" })).toBeVisible();
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the wheel holds still", async ({ page }) => {
    const ai = hold((route) => route.fulfill({ json: { groups: [] } }));
    await page.route("**/api/ai/similar", ai.handler);
    const busy = await findSimilarWaiting(page);
    expect(await wheelAnimation(page)).toBe("none");
    ai.release();
    await expect(busy).toHaveCount(0);
  });
});
