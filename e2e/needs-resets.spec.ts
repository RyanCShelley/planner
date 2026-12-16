import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { rest } from "./helpers";

// Phase 4b: the "What do I need?" resets (private, never wins), the six-needs view in the Weekly
// Review scorecard, and the switch for the Sunday needs check-in.

const shot = (page: Page, project: string, name: string) => page.screenshot({ path: `test-results/screens/needs/${project}-${name}.png` });
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/** Connection and Contribution go quiet (23 and 37 days); the other four were fed this week. */
async function feedNeeds(context: BrowserContext) {
  const call = await rest(context);
  await call("rpc/seed_celebrations", {});
  await call("wins?need=in.(connection,contribution)", {}, "DELETE");
  await call("wins?ref_key=like.needs-e2e-*", {}, "DELETE");
  const fed: [string, number][] = [["certainty", 2], ["variety", 3], ["significance", 1], ["growth", 4], ["connection", 23], ["contribution", 37]];
  for (const [need, days] of fed) {
    await call("wins", { kind: "milestone", ref_key: `needs-e2e-${need}`, title: `Fed ${need}`, need, celebrated_at: ago(days) });
  }
  return call;
}

test("What do I need? offers resets by what I'm short on and runs a timer, logging nothing", async ({ page, context }, info) => {
  const call = await rest(context);
  const before = (await call("wins?select=id")).length;
  await page.goto("/celebrate?tab=resets");
  await page.getByRole("button", { name: "What do I need?" }).click();
  const sheet = page.getByRole("dialog", { name: "What do I need?" });
  await expect(sheet.getByRole("radio", { name: /Step outside with no phone/ })).toBeVisible();
  await expect(sheet.getByRole("radio").first()).toHaveAttribute("aria-checked", "true");
  await shot(page, info.project.name, "1-resets");

  await sheet.getByRole("button", { name: "Energy" }).click();
  await expect(sheet.getByRole("button", { name: "Energy" })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("radio", { name: /Pushups or two minutes of mobility/ }).click();
  await sheet.getByRole("button", { name: "Start 2-min timer" }).click();
  const timer = sheet.getByRole("timer", { name: "Time left" });
  await expect(timer).toHaveText(/^[12]:\d\d$/);
  await expect(sheet).toContainText("Pushups or two minutes of mobility");
  await page.waitForTimeout(1200);
  await expect(timer).not.toHaveText("2:00");
  await shot(page, info.project.name, "2-timer");
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toHaveCount(0);
  // Private: a reset is never a win.
  expect((await call("wins?select=id")).length).toBe(before);
});

test("edit my resets: add, change minutes, remove", async ({ page }, info) => {
  await page.goto("/celebrate?tab=resets");
  await page.getByRole("button", { name: "What do I need?" }).click();
  await page.getByRole("link", { name: "Edit my resets" }).click();
  await expect(page).toHaveURL(/\/celebrate\?tab=resets/);
  const comfort = page.getByRole("region", { name: "Comfort" });
  const titles = () => comfort.getByRole("textbox", { name: "Reset" }).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  await expect.poll(titles).toContain("Lie flat on the floor and do actual nothing");

  const title = `Sit in the sun ${Date.now().toString(36)}`;
  await comfort.getByRole("button", { name: "Add" }).click();
  await comfort.getByRole("textbox", { name: "New Comfort reset" }).fill(title);
  await comfort.getByRole("combobox", { name: "Minutes", exact: true }).selectOption("10");
  await comfort.getByRole("button", { name: "Add" }).click();
  await expect.poll(titles).toContain(title);
  await expect(comfort.getByRole("combobox", { name: `Minutes for ${title}` })).toHaveValue("10");
  await comfort.getByRole("combobox", { name: `Minutes for ${title}` }).selectOption("15");
  await expect(comfort.getByRole("combobox", { name: `Minutes for ${title}` })).toHaveValue("15");
  await shot(page, info.project.name, "3-edit-resets");
  await comfort.getByRole("button", { name: `Remove ${title}` }).click();
  await expect.poll(titles).not.toContain(title);
});

test("the review scorecard shows the six needs and plans one for the quietest", async ({ page, context }, info) => {
  const call = await feedNeeds(context);
  try {
    await page.goto("/review?step=1");
    const needs = page.getByRole("list", { name: "Six human needs" });
    await expect(needs.getByRole("listitem", { name: /^Certainty: [1-9]/ })).toBeVisible();
    await expect(needs.getByRole("listitem", { name: "Connection: 1" })).toBeVisible();
    await expect(needs.getByRole("listitem", { name: "Contribution: none" })).toBeVisible();
    const nudge = page.getByTestId("review-nudge");
    await expect(nudge).toContainText("No Contribution in 5 weeks and no Connection in 3.");
    await shot(page, info.project.name, "4-review-needs");

    await nudge.getByRole("button", { name: "Plan one Contribution item next week" }).click();
    await expect(page.getByText("Added to Tasks: Team lunch on me")).toBeVisible();
    const added = await call<{ id: string }>("items?title=eq.Team lunch on me&done_at=is.null&select=id");
    expect(added.length).toBeGreaterThan(0);
    for (const i of added) await call(`items?id=eq.${i.id}`, {}, "DELETE");
  } finally {
    await call("wins?ref_key=like.needs-e2e-*", {}, "DELETE");
  }
});

test("the Sunday needs check-in has an off switch", async ({ page, context }) => {
  const call = await rest(context);
  await page.goto("/celebrate");
  const toggle = page.getByRole("switch", { name: "Sunday needs check-in" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect.poll(async () => (await call<{ needs_push: boolean }>("user_settings?select=needs_push"))[0]?.needs_push).toBe(false);
  await page.reload();
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect.poll(async () => (await call<{ needs_push: boolean }>("user_settings?select=needs_push"))[0]?.needs_push).toBe(true);
});
