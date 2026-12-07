import { createHash, randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";

// Connecting Claude to Helm (MCP): Settings shows the address, Claude's sign-in lands on Helm's consent
// page, Allow sends the code back to Claude, the token works on /api/mcp, and Disconnect revokes it.
const AUTH = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`;
const ANON = { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! };
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

/** Claude's side, up to the consent page: register (DCR) and start an authorization with PKCE. */
async function startClaudeSignIn(request: APIRequestContext) {
  const reg = await request.post(`${AUTH}/oauth/clients/register`, {
    headers: ANON,
    data: { client_name: "Claude", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] },
  });
  expect(reg.status()).toBe(201);
  const clientId = (await reg.json()).client_id as string;
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, state: "e2e",
    code_challenge: challenge, code_challenge_method: "S256", scope: "email offline_access" });
  const auth = await request.get(`${AUTH}/oauth/authorize?${q}`, { headers: ANON, maxRedirects: 0 });
  expect(auth.status()).toBe(302);
  const authorizationId = new URL(auth.headers().location).searchParams.get("authorization_id")!;
  return { clientId, verifier, authorizationId };
}

test("Claude connects through the consent page, uses /api/mcp, and is disconnected in Settings", async ({ page }, info) => {
  test.setTimeout(60_000);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}-claude-${name}.png`, fullPage: true });

  await page.goto("/settings#claude");
  await expect(page.getByRole("heading", { name: "Use Helm from Claude" })).toBeVisible();
  await expect(page.getByTestId("mcp-url")).toHaveText(/\/api\/mcp$/);
  await shot("1-settings");

  const { clientId, verifier, authorizationId } = await startClaudeSignIn(page.request);
  // Stand in for claude.ai so the redirect back to Claude doesn't leave the test machine.
  await page.route("https://claude.ai/**", (route) => route.fulfill({ contentType: "text/plain", body: "back in Claude" }));
  await page.goto(`/oauth/consent?authorization_id=${authorizationId}`);
  await expect(page.getByRole("heading", { name: "Allow Claude to use your Helm?" })).toBeVisible();
  await expect(page.getByText("add, change, complete and delete")).toBeVisible();
  await shot("2-consent");
  await page.getByRole("button", { name: "Allow" }).click();
  await page.waitForURL(/^https:\/\/claude\.ai\/api\/mcp\/auth_callback\?code=/);
  const code = new URL(page.url()).searchParams.get("code")!;
  expect(new URL(page.url()).searchParams.get("state")).toBe("e2e");

  const tok = await page.request.post(`${AUTH}/oauth/token`, {
    headers: ANON,
    form: { grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier },
  });
  expect(tok.status()).toBe(200);
  const accessToken = (await tok.json()).access_token as string;

  const mcp = (body: object) => page.request.post("/api/mcp", { headers: { Authorization: `Bearer ${accessToken}` }, data: body });
  const listed = await mcp({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  expect(listed.status()).toBe(200);
  expect((await listed.json()).result.tools.map((t: { name: string }) => t.name)).toContain("delete_task");
  const areas = await mcp({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_areas", arguments: {} } });
  expect((await areas.json()).result.isError).toBe(false);

  await page.goto("/settings#claude");
  const grant = page.getByTestId("oauth-grant").filter({ hasText: "Claude" }).first();
  await expect(grant).toBeVisible();
  await shot("3-connected");
  const before = await page.getByTestId("oauth-grant").count();
  await grant.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByTestId("oauth-grant")).toHaveCount(before - 1);
});

test("signed out, the consent page asks to sign in first", async ({ browser }, info) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  const { authorizationId } = await startClaudeSignIn(page.request);
  await page.goto(`/oauth/consent?authorization_id=${authorizationId}`);
  await expect(page.getByRole("heading", { name: "Sign in to connect" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-claude-0-signed-out.png`, fullPage: true });
  await context.close();
});

test("/api/mcp without a token answers with the sign-in challenge", async ({ request }) => {
  const res = await request.post("/api/mcp", { data: { jsonrpc: "2.0", id: 1, method: "initialize" } });
  expect(res.status()).toBe(401);
  expect(res.headers()["www-authenticate"]).toMatch(/^Bearer resource_metadata=".*\/api\/oauth-protected-resource"$/);
});
