import { expect, test } from "@playwright/test";
import { rest, uid } from "./helpers";

// PR B: Pilot (day-to-day) & Navigator (strategy) + Channels workspace (/companion).

test("Pilot & Navigator workspace creates a channel, switches companion, pins, and sends a message", async ({ page, context }, info) => {
  const call = await rest(context);
  const channelTitle = uid("Q1 Strategy");

  await page.route("**/api/discuss/topics/*/messages", (route) => {
    const body = (route.request().postDataJSON() as { body: string; companion?: string }) ?? { body: "" };
    const role = body.companion === "pilot" ? "Pilot" : "Navigator";
    const now = new Date().toISOString();
    const id = route.request().url().split("/topics/")[1].split("/")[0];
    return route.fulfill({
      json: {
        topic: {
          id,
          title: channelTitle,
          summary: `${role} reply to: ${body.body}`,
          project_id: null,
          area_id: null,
          companion: body.companion ?? "navigator",
          pinned: true,
          created_at: now,
          updated_at: now,
        },
        user_message: { id: "u-1", topic_id: id, role: "user", body: body.body, created_at: now },
        assistant_message: {
          id: "a-1",
          topic_id: id,
          role: "assistant",
          body: `${role} reply to: ${body.body}`,
          created_at: now,
        },
      },
    });
  });

  try {
    await page.goto("/companion");
    await expect(page.getByRole("heading", { name: "Pilot & Navigator", level: 1 })).toBeVisible();

    // Create a Navigator channel
    await page.getByRole("button", { name: "New channel", exact: true }).first().click();
    const modal = page.getByRole("dialog", { name: "New channel" });
    await modal.getByLabel("Channel name").fill(channelTitle);
    const created = page.waitForResponse((r) => r.url().includes("/api/discuss/topics") && r.request().method() === "POST" && r.ok());
    await modal.getByRole("button", { name: "Create channel" }).click();
    await created;
    await expect(modal).toHaveCount(0);

    // Channel opens with Navigator active; switch to Pilot and pin it
    await expect(page.getByRole("heading", { name: channelTitle, level: 2 })).toBeVisible();
    const switcher = page.getByRole("group", { name: "Channel companion" });
    await expect(switcher.getByRole("button", { name: "Navigator" })).toHaveAttribute("aria-pressed", "true");
    const patched = page.waitForResponse((r) => r.url().includes("/api/discuss/topics/") && r.request().method() === "PATCH" && r.ok());
    await switcher.getByRole("button", { name: "Pilot" }).click();
    await patched;
    await expect(switcher.getByRole("button", { name: "Pilot" })).toHaveAttribute("aria-pressed", "true");

    const pinned = page.waitForResponse((r) => r.url().includes("/api/discuss/topics/") && r.request().method() === "PATCH" && r.ok());
    await page.getByRole("button", { name: "Pin channel" }).click();
    await pinned;
    await expect(page.getByRole("button", { name: "Unpin channel" })).toBeVisible();

    // Send a message as Pilot
    await page.getByRole("textbox", { name: "Message Pilot" }).fill("Help me prioritize today");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByRole("region", { name: `Channel ${channelTitle}` }).getByText("Pilot reply to: Help me prioritize today")).toBeVisible();
    await page.screenshot({ path: `test-results/screens/${info.project.name}-companion-channel.png` });

    // Clean up channel via Delete
    await page.getByRole("button", { name: "Delete channel" }).click();
    const deleted = page.waitForResponse((r) => r.url().includes("/api/discuss/topics/") && r.request().method() === "DELETE" && r.ok());
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await deleted;
  } finally {
    await call(`discuss_topics?title=eq.${encodeURIComponent(channelTitle)}`, {}, "DELETE").catch(() => {});
  }
});
