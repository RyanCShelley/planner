import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { rest } from "./helpers";

type Profile = { id: string; version: number; rules: string[]; status: string; source: string };

const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

/** The test user is shared across specs and projects: set every earlier version aside so each test starts with no rules. */
async function freshProfile(context: BrowserContext) {
  const call = await rest(context);
  await call("triage_profiles?status=neq.discarded", { status: "discarded" }, "PATCH");
  const [latest] = await call<Profile>("triage_profiles?select=version&order=version.desc&limit=1");
  return { call, next: (latest?.version ?? 0) + 1 };
}

const shot = (page: Page, project: string, name: string) =>
  page.screenshot({ path: `test-results/screens/${project === "mac" ? "mac" : "iphone"}-${name}.png`, fullPage: true });

test("Ryan can write his own filing rules before Helm has learned anything", async ({ page, context }, info) => {
  const { call, next } = await freshProfile(context);
  await page.goto("/settings#rules");
  await expect(page.getByRole("heading", { name: "How Helm files your Inbox" })).toBeVisible();
  await page.getByRole("button", { name: "Write your rules" }).click();

  await page.getByLabel("Rule 1", { exact: true }).fill("Church music emails → Faith · Sunday Music · 15 min");
  await page.getByRole("button", { name: "Add rule" }).click();
  await page.getByLabel("Rule 2", { exact: true }).fill("Gym, runs and stretching → Fortitude · 30 min");
  await page.getByRole("button", { name: "Add rule" }).click(); // a blank line is dropped on save
  await shot(page, info.project.name, "profile-write");
  await page.getByRole("button", { name: "Save rules" }).click();

  const current = page.getByTestId("current-rules");
  await expect(current.getByText("Church music emails → Faith · Sunday Music · 15 min")).toBeVisible();
  await expect(current.getByText(`v${next} · approved`)).toBeVisible();
  const [saved] = await call<Profile>(`triage_profiles?version=eq.${next}&select=rules,status,source`);
  expect(saved).toMatchObject({
    status: "approved",
    source: "edited",
    rules: ["Church music emails → Faith · Sunday Music · 15 min", "Gym, runs and stretching → Fortitude · 30 min"],
  });
  await noErrors(page);
});

test("a draft from Helm is flagged in the Inbox, and only becomes active after review", async ({ page, context }, info) => {
  const { call, next } = await freshProfile(context);
  await call("triage_profiles", { version: next, rules: ["Church music emails → Faith · Sunday Music · 15 min"], status: "approved", source: "edited", approved_at: new Date(Date.now() - 86_400_000).toISOString() });
  await call("triage_profiles", {
    version: next + 1,
    decisions: 42,
    rules: [
      "Church music emails → Faith · Sunday Music · 15 min",
      "Deer model and Game ID work → Field & Function · Deer model · 90 min",
      "Anything about invoices → General · 10 min",
    ],
  });

  // Some filed items before and after the first rules, for the accuracy card.
  const task = (area: string, est: number) => ({ type: "task", area, target: null, est_min: est });
  const old = new Date(Date.now() - 3 * 86_400_000).toISOString();
  await call("triage_feedback", [
    ...Array.from({ length: 6 }, (_, i) => ({ title: `Before ${i}`, suggested: task("General", 60), chosen: task(i < 2 ? "General" : "Faith", i < 3 ? 60 : 15), edited: i >= 2, created_at: old })),
    ...Array.from({ length: 6 }, (_, i) => ({ title: `After ${i}`, suggested: task("Faith", 15), chosen: task("Faith", i < 5 ? 15 : 30), edited: i >= 5, created_at: new Date().toISOString() })),
  ]);

  await page.goto("/inbox");
  await expect(page.getByRole("link", { name: /Helm drafted 3 filing rules/ })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name === "mac" ? "mac" : "iphone"}-profile-inbox-banner.png` });
  await page.getByRole("link", { name: /Helm drafted 3 filing rules/ }).click();
  await expect(page).toHaveURL(/\/settings#rules$/);

  const draft = page.getByTestId("draft-rules");
  await expect(draft.getByText("from your last 42 decisions")).toBeVisible();
  await expect(page.getByLabel("Organize accuracy").getByText("Since you approved rules")).toBeVisible();
  // Still the old rules until approved.
  await expect(page.getByTestId("current-rules").getByText("Deer model")).toHaveCount(0);
  await shot(page, info.project.name, "profile-draft");

  await draft.getByLabel("Rule 3", { exact: true }).fill("Invoices and bills → Field & Function · 10 min");
  await draft.getByRole("button", { name: "Remove rule 1" }).click();
  await draft.getByRole("button", { name: "Approve rules" }).click();

  await expect(page.getByTestId("draft-rules")).toHaveCount(0);
  const current = page.getByTestId("current-rules");
  await expect(current.getByText("Invoices and bills → Field & Function · 10 min")).toBeVisible();
  await expect(current.getByText("Church music emails")).toHaveCount(0);
  await expect(page.getByText("Earlier versions")).toBeVisible();
  await shot(page, info.project.name, "profile-approved");

  const [approved] = await call<Profile>(`triage_profiles?version=eq.${next + 1}&select=rules,status,source`);
  expect(approved).toMatchObject({
    status: "approved",
    source: "edited",
    rules: ["Deer model and Game ID work → Field & Function · Deer model · 90 min", "Invoices and bills → Field & Function · 10 min"],
  });
  await page.goto("/inbox");
  await expect(page.getByRole("link", { name: /filing rules/ })).toHaveCount(0);
  await noErrors(page);
});

test("discarding a draft keeps the current rules", async ({ page, context }) => {
  const { call, next } = await freshProfile(context);
  await call("triage_profiles", { version: next, rules: ["Keep me → General"], status: "approved", approved_at: new Date().toISOString() });
  await call("triage_profiles", { version: next + 1, rules: ["Throw me away → General"] });

  await page.goto("/settings#rules");
  await page.getByTestId("draft-rules").getByRole("button", { name: "Discard" }).click();
  await expect(page.getByTestId("draft-rules")).toHaveCount(0);
  await expect(page.getByTestId("current-rules").getByText("Keep me → General")).toBeVisible();
  const [row] = await call<Profile>(`triage_profiles?version=eq.${next + 1}&select=status`);
  expect(row.status).toBe("discarded");
  await noErrors(page);
});
