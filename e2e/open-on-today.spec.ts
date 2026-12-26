import { expect, test, type Page } from "@playwright/test";
import { localToday, openCapture, openNote, uid } from "./helpers";

// "The app always opens on Today" (Ryan, 2026-12-26). iOS brings the installed app back on the page it was left on.

async function open(page: Page, path: string, { installed = true } = {}) {
  await page.clock.install();
  // A clock that jumps ahead must not renew the sign-in every other test shares.
  await page.route("**/auth/v1/token**", (r) => r.fulfill({ status: 500, json: {} }));
  await page.addInitScript((home) => {
    if (home) Object.defineProperty(navigator, "standalone", { value: true });
    let state = "visible";
    Object.defineProperty(document, "visibilityState", { get: () => state });
    Object.assign(window, { __show: (s: string) => { state = s; document.dispatchEvent(new Event("visibilitychange")); } });
  }, installed);
  await page.goto(path);
}
const show = (page: Page, state: "hidden" | "visible") =>
  page.evaluate((s) => (window as unknown as { __show: (s: string) => void }).__show(s), state);

async function leave(page: Page, minutes: number) {
  await page.clock.runFor(1500); // Let anything that saves itself finish.
  await page.waitForTimeout(400);
  await show(page, "hidden");
  await page.clock.fastForward(minutes * 60_000);
}
async function comeBack(page: Page) {
  await show(page, "visible");
  await page.clock.runFor(1000);
  await page.waitForTimeout(300);
}

test("coming back to the installed app after a while, or on a new day, opens Today", async ({ page }) => {
  await open(page, "/actions");
  await leave(page, 2);
  await comeBack(page);
  await expect(page).toHaveURL(/\/actions/);
  await leave(page, 6);
  await comeBack(page);
  await expect(page).toHaveURL(/\/helm$/);

  await page.goto("/projects");
  // Two minutes that cross midnight in New York.
  await page.clock.runFor(1500);
  await page.clock.setSystemTime(new Date(`${localToday()}T23:59:00-05:00`));
  await show(page, "hidden");
  await page.clock.fastForward(2 * 60_000);
  await comeBack(page);
  await expect(page).toHaveURL(/\/helm$/);
});

test("an ordinary browser tab stays where it was", async ({ page }) => {
  await open(page, "/actions", { installed: false });
  await leave(page, 10);
  await comeBack(page);
  await expect(page).toHaveURL(/\/actions/);
});

test("half-typed words keep him where he is; a note that saved itself doesn't", async ({ page, context }) => {
  await open(page, "/actions");
  await openCapture(page);
  await page.getByRole("textbox", { name: "Task text" }).fill("Half a thou");
  await leave(page, 10);
  await comeBack(page);
  await expect(page).toHaveURL(/\/actions/);
  await expect(page.getByRole("textbox", { name: "Task text" })).toHaveValue("Half a thou");

  // Any field at all, not only the ones that know about this.
  await page.goto("/settings");
  await page.getByRole("textbox").first().fill("Half an instruction");
  await leave(page, 10);
  await comeBack(page);
  await expect(page).toHaveURL(/\/settings/);

  await openNote(page, context, uid("Thought"));
  await page.getByRole("textbox", { name: "Title" }).fill(uid("Saved thought"));
  await page.clock.runFor(1000);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await leave(page, 10);
  await comeBack(page);
  await expect(page).toHaveURL(/\/helm$/);
});

test("a tapped notification keeps its page, whether it reports before or after the app is back", async ({ page }) => {
  await open(page, "/actions");
  const tap = (url: string) => page.evaluate((u) => navigator.serviceWorker.dispatchEvent(
    new MessageEvent("message", { data: { type: "helm:notification", url: u } })), url);
  await leave(page, 10);
  await tap("/actions");
  await comeBack(page);
  await expect(page).toHaveURL(/\/actions/);

  await leave(page, 10);
  await comeBack(page);
  await expect(page).toHaveURL(/\/helm$/);
  await tap("/actions");
  await expect(page).toHaveURL(/\/actions/);
});
