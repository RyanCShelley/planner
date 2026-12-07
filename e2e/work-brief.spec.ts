import { expect, test } from "@playwright/test";
import { localToday, rest, shiftDays } from "./helpers";

// Teamwork work brief: CI has no Teamwork key, so the connection and today's brief are written with the service
// key (as the server does), then Today and Settings are checked. The live API test covers the fetch and the grants.
const service = () => process.env.SUPABASE_SERVICE_ROLE_KEY!;
const sb = (path: string, init: RequestInit = {}) =>
  fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: service(), Authorization: `Bearer ${service()}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates", ...(init.headers ?? {}) },
  });

test("the work brief shows on Today, expands, and can be switched off and disconnected", async ({ page, context }, info) => {
  test.setTimeout(60_000);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}-work-brief-${name}.png`, fullPage: true });
  const call = await rest(context);
  const [{ user_id }] = await call<{ user_id: string }>("areas?select=user_id&limit=1");
  const today = localToday();

  try {
    expect((await sb("work_brief_settings?on_conflict=user_id", { method: "POST", body: JSON.stringify({
      user_id, site: "smamarketing.teamwork.com", api_key: "secret-key-never-shown", teamwork_user_id: 157449, teamwork_name: "Ryan Shelley", enabled: true,
    }) })).ok).toBe(true);
    const tasks = [
      { id: 2, name: "Set up local business license", due: shiftDays(today, -2), when: "overdue", project: "SMA Admin", url: "https://smamarketing.teamwork.com/app/tasks/2" },
      { id: 1, name: "Growth Actions Report", due: today, when: "today", project: "OrganicIQ Consulting", url: "https://smamarketing.teamwork.com/app/tasks/1" },
      { id: 3, name: "Visibility Monitoring", due: shiftDays(today, 3), when: "upcoming", project: "OrganicIQ Consulting", url: "https://smamarketing.teamwork.com/app/tasks/3" },
    ];
    const mentions = [{ id: "comment-9", kind: "comment", from: "Jess Lee", on: "Growth Actions Report", project: "OrganicIQ Consulting",
      at: new Date().toISOString(), text: "Can you check the numbers before it goes out?", url: "https://smamarketing.teamwork.com/app/tasks/1?c=9" }];
    expect((await sb("daily_briefs?on_conflict=user_id,day,source", { method: "POST", body: JSON.stringify({
      user_id, day: today, source: "teamwork", tasks, mentions,
      summary: "The business license is two days overdue and the Growth Actions Report is due today. Jess asked you to check its numbers.\n1 overdue, 1 due today, 1 in the next 7 days, 1 new @mention.",
    }) })).ok).toBe(true);

    await page.goto("/actions");
    const card = page.getByTestId("work-brief");
    await expect(card).toBeVisible();
    await expect(page.getByTestId("work-brief-summary")).toContainText("Growth Actions Report is due today");
    await expect(card).not.toContainText("secret-key");
    await shot("1-today");

    await card.getByRole("button", { name: /Show 3 tasks and 1 mention/ }).click();
    await expect(card.getByRole("heading", { name: "Overdue · 1" })).toBeVisible();
    await expect(card.getByRole("heading", { name: "Mentions · 1" })).toBeVisible();
    const link = card.getByRole("link", { name: /Growth Actions Report/ }).last();
    await expect(link).toHaveAttribute("href", "https://smamarketing.teamwork.com/app/tasks/1");
    await expect(link).toHaveAttribute("target", "_blank");
    await shot("2-open");

    // Settings: connected, key never shown, vacation switch.
    await page.goto("/settings#brief");
    await expect(page.getByRole("heading", { name: "Work brief from Teamwork" })).toBeVisible();
    await expect(page.getByText("Connected to smamarketing.teamwork.com")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("secret-key");
    const toggle = page.getByRole("switch", { name: "Weekday morning brief" });
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect(page.getByText(/Off: no briefs until you switch it back on/)).toBeVisible();
    await shot("3-settings-off");

    await page.goto("/actions");
    await expect(page.getByTestId("work-brief")).toContainText("The weekday brief is off.");

    await page.goto("/settings#brief");
    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByRole("heading", { name: "Connect Teamwork" })).toBeVisible();
    await expect(page.getByLabel("Teamwork address")).toHaveValue("smamarketing.teamwork.com");
    await shot("4-disconnected");

    await page.goto("/actions");
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("work-brief")).toHaveCount(0);
  } finally {
    await sb(`work_brief_settings?user_id=eq.${user_id}`, { method: "DELETE" });
    await sb(`daily_briefs?user_id=eq.${user_id}`, { method: "DELETE" });
  }
});

test("connecting refuses an address that isn't Teamwork", async ({ page }) => {
  await page.goto("/settings#brief");
  await page.getByLabel("Teamwork address").fill("evil.example.com");
  await page.getByLabel("Teamwork API key").fill("abcdefgh123");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Use your Teamwork address, like yourcompany.teamwork.com.")).toBeVisible();
});
