import { expect, test } from "@playwright/test";
import { localToday, makeProject, shiftDays, uid } from "./helpers";

// Part 7A: Events (G1), Discuss saved topics (G2), and unified Settings Connections (G4).

test("Events shows upcoming timed and all-day events grouped by day, view only", async ({ page }) => {
  const t = localToday();
  const tomorrow = shiftDays(t, 1);
  await page.route("**/api/calendar/events*", (route) =>
    route.fulfill({
      json: {
        connected: true,
        events: [
          {
            id: "ev-all-day",
            title: "Company Retreat",
            start: t,
            end: tomorrow,
            all_day: true,
            calendar_name: "Personal calendar",
          },
          {
            id: "ev-standup",
            title: "Team stand-up",
            start: `${t}T09:00:00-05:00`,
            end: `${t}T09:30:00-05:00`,
            all_day: false,
            calendar_name: "Work calendar",
          },
          {
            id: "ev-tomorrow",
            title: "Sprint planning",
            start: `${tomorrow}T10:00:00-05:00`,
            end: `${tomorrow}T11:00:00-05:00`,
            all_day: false,
            calendar_name: "Work calendar",
          },
        ],
      },
    }),
  );

  await page.goto("/events");
  await expect(page.getByRole("heading", { name: "Events", level: 1 })).toBeVisible();
  await expect(page.getByText("Upcoming calendar · View only")).toBeVisible();
  await expect(page.getByText("All day")).toBeVisible();
  await expect(page.getByText("Company Retreat")).toBeVisible();
  await expect(page.getByText("Team stand-up")).toBeVisible();
  await expect(page.getByText("Sprint planning")).toBeVisible();

  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw).toBeLessThanOrEqual(cw + 2);
});

test("Discuss saves a topic, links to a project, and keeps the thread", async ({ page, context }) => {
  const projTitle = uid("Discuss project");
  const topicTitle = uid("Architecture notes");
  const { project } = await makeProject(context, projTitle);

  await page.goto("/discuss");
  await expect(page.getByRole("heading", { name: "Discuss", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "New topic" }).click();
  await page.getByRole("textbox", { name: "Topic title" }).fill(topicTitle);
  await page.getByLabel("Related project (optional)").selectOption(project.id);
  const created = page.waitForResponse((r) => r.url().includes("/api/discuss/topics") && r.request().method() === "POST" && r.ok());
  await page.getByRole("button", { name: "Create topic" }).click();
  const res = await created;
  const { topic } = (await res.json()) as { topic: { id: string } };

  await expect(page.getByText("This thread stays with this topic.")).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(projTitle) })).toHaveAttribute("href", `/projects/${project.id}`);

  // Reloading keeps the saved topic in Your topics.
  await page.goto("/discuss");
  await expect(page.getByRole("list", { name: "Saved topics" }).getByText(topicTitle)).toBeVisible();

  // Clean up via UI delete.
  await page.getByRole("list", { name: "Saved topics" }).getByText(topicTitle).click();
  await page.getByRole("button", { name: "Delete topic" }).click();
  const deleted = page.waitForResponse((r) => r.url().includes(`/api/discuss/topics/${topic.id}`) && r.request().method() === "DELETE" && r.ok());
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await deleted;
});

test("Settings Connections keeps Calendar, Teamwork, AI model, and Claude together without GitHub", async ({ page }) => {
  await page.goto("/settings#connections");
  const overview = page.getByRole("region", { name: "Connections overview" });
  await expect(overview.getByText("Google Calendar", { exact: true })).toBeVisible();
  await expect(overview.getByText("Teamwork", { exact: true })).toBeVisible();
  await expect(overview.getByText("AI model", { exact: true })).toBeVisible();
  await expect(overview.getByText("Claude (MCP)", { exact: true })).toBeVisible();
  await expect(overview.getByText("GitHub")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Use Helm from Claude" })).toBeVisible();
});
