import { expect, test } from "@playwright/test";
import { uid } from "./helpers";

// Gmail capture: the script in Settings carries this site's address and the fresh token; an email sent the way
// the script sends it lands once in the Inbox, with a link back to Gmail.
test("an email labelled Helm becomes one Inbox task with a link back to Gmail", async ({ page }, info) => {
  test.setTimeout(60_000);
  const shot = (name: string) => page.screenshot({ path: `test-results/screens/${info.project.name}-gmail-${name}.png`, fullPage: true });
  const subject = uid("Contract renewal");

  await page.goto("/settings#capture");
  await page.getByLabel("Token name").fill(uid("Gmail work"));
  await page.getByRole("button", { name: "Make token" }).click();
  const token = (await page.getByTestId("token-value").textContent())!.trim();
  const script = page.getByTestId("gmail-script");
  await expect(script).toContainText(`const HELM_TOKEN = '${token}';`);
  await expect(script).toContainText(new URL("/api/capture/email", page.url()).toString());
  await expect(page.getByRole("button", { name: "Copy Gmail script" })).toBeVisible();
  await page.getByRole("heading", { name: /Gmail: label an email/ }).scrollIntoViewIfNeeded();
  await shot("1-settings");

  const id = `e2e${Date.now().toString(36)}`;
  const email = {
    message_id: id, subject, from: "Jess Lee <jess@acme.com>", account: "ryan@work.com",
    text: "Hi Ryan,\nThe contract renews on the 15th. Can you confirm by Friday?",
    link: `https://mail.google.com/mail/?authuser=ryan%40work.com#all/${id}`,
  };
  const send = () => page.request.post("/api/capture/email", { headers: { Authorization: `Bearer ${token}` }, data: email });
  const first = await send();
  expect(first.status()).toBe(200);
  const body = await first.json();
  expect(body.added).toBe(true);
  // CI has no AI key, so the subject is the title.
  expect(body.title).toBe(`Email: ${subject}`);
  expect((await (await send()).json()).added).toBe(false);

  await page.goto("/actions?show=nodate");
  const row = page.getByText(`Email: ${subject}`);
  await expect(row).toHaveCount(1);
  await row.click();
  const sheet = page.getByRole("dialog", { name: "Task", exact: true });
  await expect(sheet.getByRole("link", { name: "Open in Gmail" })).toHaveAttribute("href", email.link);
  await expect(sheet).toContainText("From: Jess Lee <jess@acme.com>");
  await shot("2-task");
});
