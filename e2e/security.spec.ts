import { expect, test } from "@playwright/test";
import { rest } from "./helpers";

// Security headers are on every page, and the policy doesn't break the app at Mac or iPhone width.
test("security headers are set and the content policy blocks nothing Helm needs", async ({ page }, info) => {
  test.setTimeout(60_000);
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to (load|connect|execute|frame|apply)/i.test(m.text())) violations.push(m.text());
  });

  const res = await page.goto("/actions?show=nodate");
  const h = res!.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("object-src 'none'");
  expect(h["content-security-policy"]).toContain(new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin);
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();

  for (const path of ["/actions", "/projects", "/review", "/settings"]) {
    await page.goto(path);
    await expect(page.locator("main").first()).toBeVisible();
    await page.waitForTimeout(1000); // let data, realtime and calendar requests start
  }
  await page.screenshot({ path: `test-results/screens/${info.project.name}-security-settings.png` });
  expect(violations).toEqual([]);
});

// The Google refresh token can be saved from the browser but never read back.
test("Google tokens are write-only for the signed-in user", async ({ context }) => {
  const call = await rest(context);
  await call("rpc/save_google_tokens", { p_access_token: "e2e-access", p_refresh_token: "e2e-refresh", p_expires_in: 3600 });
  const [row] = await call<{ provider: string; scope: string | null }>("user_integrations?select=provider,scope");
  expect(row.provider).toBe("google_calendar");
  await expect(call("user_integrations?select=refresh_token")).rejects.toThrow(/permission denied/);
  await expect(call("user_integrations?select=*")).rejects.toThrow(/permission denied/);
  // Disconnect again so the other tests see Google Calendar as not connected.
  await call("user_integrations?provider=eq.google_calendar", undefined, "DELETE");
  expect(await call("user_integrations?select=provider")).toEqual([]);
});
