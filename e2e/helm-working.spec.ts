import { expect, test, type Page, type Route } from "@playwright/test";
import { uid } from "./helpers";

// Every AI wait shows the same moving "Helm is working" signal, and holds still under reduced motion.
const capture = (page: Page) => page.getByRole("dialog", { name: "Quick Capture" });
const wheelAnimation = (page: Page) =>
  page.locator("[data-helm-working]").first().evaluate((el) => getComputedStyle(el).animationName);

/** Holds an AI request open until release() is called, so the waiting state can be checked. */
function hold(reply: (route: Route) => Promise<void>) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  return { handler: async (route: Route) => { await gate; await reply(route); }, release: () => release() };
}

async function addToInbox(page: Page, title: string) {
  await page.getByRole("button", { name: "Quick Capture", exact: true }).click();
  await capture(page).getByRole("textbox", { name: "Task text" }).fill(title);
  await capture(page).getByRole("button", { name: "Save to Inbox" }).click();
  await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
}

test("Organize Inbox shows a moving Helm banner with a running timer until suggestions arrive", async ({ page }, info) => {
  const title = uid("Call the plumber");
  const ai = hold(async (route) => {
    const body = route.request().postDataJSON() as { items: { id: string }[] };
    await route.fulfill({ json: { suggestions: body.items.map((item) => ({ id: item.id, type: "task", area: "Faith", project: null, reason: "test" })) } });
  });
  await page.route("**/api/ai/triage-batch", ai.handler);

  await page.goto("/inbox");
  await addToInbox(page, title);
  await page.getByRole("button", { name: "Options" }).click();
  await page.getByRole("button", { name: "Organize Inbox with Helm" }).click();

  const banner = page.getByRole("status").filter({ hasText: "Helm is organizing tasks…" });
  await expect(banner).toBeVisible();
  expect(await wheelAnimation(page)).toBe("helm-wheel");
  await expect(banner.getByText(/^\d+s$/)).toBeVisible({ timeout: 4_000 }); // the timer shows the wait is alive
  await page.screenshot({ path: `test-results/screens/${info.project.name}-helm-organizing.png` });

  ai.release();
  await expect(banner).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Helm suggestions" })).toBeVisible();
});

test("Chunk with Helm turns the wheel inside the button while it works", async ({ page }, info) => {
  const ai = hold((route) => route.fulfill({ json: { chunks: [{ title: "Prep", items: ["Measure boards"] }] } }));
  await page.route("**/api/ai/chunk", ai.handler);

  await page.goto("/projects");
  await page.getByRole("button", { name: /^New project in/ }).first().click();
  await page.waitForURL("**/projects/*");
  await page.getByPlaceholder(/Helm pulls out the actions/).fill("Measure boards");
  await page.getByRole("button", { name: /Next: Chunk with Helm/ }).click();

  const busy = page.getByRole("button", { name: "Chunking…" });
  await expect(busy).toBeDisabled();
  await expect(busy.locator("[data-helm-working]")).toHaveCount(1);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-helm-chunking.png` });
  ai.release();
  await expect(page.getByRole("heading", { name: "2. Chunk Related Actions" })).toBeVisible();
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the banner holds still but the timer keeps counting", async ({ page }) => {
    const title = uid("Renew passport");
    const ai = hold((route) => route.fulfill({ json: { suggestions: [] } }));
    await page.route("**/api/ai/triage-batch", ai.handler);

    await page.goto("/inbox");
    await addToInbox(page, title);
    await page.getByRole("button", { name: "Options" }).click();
    await page.getByRole("button", { name: "Organize Inbox with Helm" }).click();

    const banner = page.getByRole("status").filter({ hasText: "Helm is organizing tasks…" });
    await expect(banner).toBeVisible();
    expect(await wheelAnimation(page)).toBe("none");
    await expect(banner.getByText(/^\d+s$/)).toBeVisible({ timeout: 4_000 });
    ai.release();
    await expect(banner).toHaveCount(0);
  });
});
