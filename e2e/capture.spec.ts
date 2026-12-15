import { expect, test } from "@playwright/test";
import { uid } from "./helpers";

// Watch / Mac capture: make a token in Settings, send dictation the way the Shortcut does, see it in the Inbox, revoke.
test("a capture token adds dictation to the Inbox until it is revoked", async ({ page }, info) => {
  test.setTimeout(60_000);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}-capture-${name}.png`, fullPage: true });
  const label = uid("Watch");
  const said = uid("Call the plumber about the sink");

  await page.goto("/settings#capture");
  await expect(page.getByRole("heading", { name: "Capture from your watch and Mac" })).toBeVisible();
  await expect(page.getByTestId("capture-endpoint")).toHaveText(/\/api\/capture$/);
  await page.getByLabel("Token name").fill(label);
  await page.getByRole("button", { name: "Make token" }).click();
  const token = (await page.getByTestId("token-value").textContent())!.trim();
  expect(token).toMatch(/^helm_cap_/);
  await expect(page.getByTestId("capture-token").filter({ hasText: label })).toContainText("Never used");
  await shot("1-token");

  // Exactly what the Shortcut sends (Get Contents of URL, JSON body).
  const send = () => page.request.post("/api/capture", {
    headers: { Authorization: `Bearer ${token}` },
    data: { text: said, source: "Apple Watch" },
  });
  const res = await send();
  expect(res.status()).toBe(200);
  const body = await res.json();
  // CI has no AI key, so this also proves a capture is kept when cleanup can't run.
  expect(body.message).toMatch(/^Added to Helm/);
  expect(body.lines.join(" ")).toContain("plumber");

  await page.goto("/actions?show=nodate");
  await expect(page.getByText(body.lines[0]).first()).toBeVisible();
  await shot("2-inbox");

  await page.goto("/settings#capture");
  const row = page.getByTestId("capture-token").filter({ hasText: label });
  await expect(row).toContainText("Used just now");
  await row.getByRole("button", { name: `Revoke ${label}` }).click();
  await expect(row).toContainText("The Shortcut stops working.");
  await shot("3-confirm-revoke");
  await row.getByRole("button", { name: "Revoke", exact: true }).click();
  await expect(page.getByTestId("capture-token").filter({ hasText: label })).toHaveCount(0);

  const after = await send();
  expect(after.status()).toBe(401);
  expect((await after.json()).message).toBe("Not added to Helm: Invalid capture token");
});

test("capture refuses a request with no token", async ({ request }) => {
  const res = await request.post("/api/capture", { data: { text: "hello" } });
  expect(res.status()).toBe(401);
  expect((await res.json()).message).toMatch(/^Not added to Helm/);
});
