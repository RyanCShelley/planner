import { expect, test, type Page } from "@playwright/test";
import { rest, uid } from "./helpers";

// "The screen jumps" (Ryan, 2026-12-18). Guards for each cause that was found and fixed:
// iPhone zooming in on a small field, a page wider than the screen (iPad zooms out and slides sideways),
// a Mac page drawing its iPhone layout first, and sections popping in above what you're reading.

/** Counts layout shifts from the moment the page starts loading. */
async function watchShifts(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __shift: number };
    w.__shift = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__shift += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
}
const shift = (page: Page) => page.evaluate(() => (window as unknown as { __shift: number }).__shift);

test("iPhone never zooms in on a field (viewport caps the focus zoom)", async ({ page }) => {
  await page.goto("/helm");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /maximum-scale=1/);
});

test("pages fit the screen: nothing wider than the window, so it never zooms out or slides sideways", async ({ page, context }, info) => {
  // The month tracker is wider than an iPad's content column; it must scroll inside its card, not widen the page.
  const call = await rest(context);
  await call("disciplines", { name: uid("Read"), cadence: "daily" });
  if (info.project.name === "mac") await page.setViewportSize({ width: 900, height: 900 });
  for (const path of ["/helm", "/actions", "/review", "/projects", "/disciplines", "/celebrate", "/notebooks", "/settings"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const { inner, client, scroll } = await page.evaluate(() => ({
      inner: window.innerWidth, client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
    }));
    expect(scroll, `${path} is wider than the screen`).toBeLessThanOrEqual(client);
    expect(inner, `${path} widened the layout viewport`).toBe(page.viewportSize()!.width);
  }
});

test("Tasks, Review and Celebrate don't jump while they load", async ({ page }, info) => {
  test.skip(info.project.name !== "mac", "the iPhone layout is the default, so the flash was Mac only");
  await watchShifts(page);
  for (const path of ["/actions", "/review", "/celebrate"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    expect(await shift(page), `${path} moved while loading`).toBeLessThan(0.01);
  }
});
