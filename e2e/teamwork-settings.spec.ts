import { expect, test } from "@playwright/test";
import { rest } from "./helpers";

// Teamwork connection: CI has no Teamwork key, so the connection is written with the service key (as the server
// does), then Settings is checked. The live API test covers the key check and the grants. The weekday work brief
// was removed on 2026-12-15, so Today shows no Teamwork card.
const service = () => process.env.SUPABASE_SERVICE_ROLE_KEY!;
const sb = (path: string, init: RequestInit = {}) =>
  fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: service(), Authorization: `Bearer ${service()}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates", ...(init.headers ?? {}) },
  });

test("Settings shows the Teamwork connection without the key, Today has no brief, and it disconnects", async ({ page, context }, info) => {
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}-teamwork-${name}.png`, fullPage: true });
  const call = await rest(context);
  const [{ user_id }] = await call<{ user_id: string }>("areas?select=user_id&limit=1");

  try {
    expect((await sb("work_brief_settings?on_conflict=user_id", { method: "POST", body: JSON.stringify({
      user_id, site: "smamarketing.teamwork.com", api_key: "secret-key-never-shown", teamwork_user_id: 157449, teamwork_name: "Ryan Shelley", enabled: true,
    }) })).ok).toBe(true);

    await page.goto("/actions?show=today");
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("work-brief")).toHaveCount(0);

    await page.goto("/settings#teamwork");
    await expect(page.getByRole("heading", { name: "Teamwork", exact: true })).toBeVisible();
    await expect(page.getByText("Connected to smamarketing.teamwork.com")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("secret-key");
    await expect(page.getByRole("switch", { name: "Weekday morning brief" })).toHaveCount(0);
    await shot("1-connected");

    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByRole("heading", { name: "Connect Teamwork" })).toBeVisible();
    await expect(page.getByLabel("Teamwork address")).toHaveValue("smamarketing.teamwork.com");
    await shot("2-disconnected");
  } finally {
    await sb(`work_brief_settings?user_id=eq.${user_id}`, { method: "DELETE" });
  }
});
