import { expect, test, type Page } from "@playwright/test";
import { localToday, rest } from "./helpers";

// Pick which calendars and events show in helm. (Ryan, 2026-12-25). Google itself is mocked; what he picks is saved for real.

const CHOIR = "choir@group.calendar.google.com";

async function mockGoogle(page: Page) {
  const t = localToday();
  const ev = (id: string, title: string, hour: string, more: object = {}) => ({
    id: `me@x.com:${id}`, title, start: `${t}T${hour}:00:00-05:00`, end: `${t}T${hour}:45:00-05:00`, all_day: false,
    calendar_id: "me@x.com", calendar_name: "Ryan", calendar_primary: true, series_id: null, ...more,
  });
  await page.route("**/api/calendar/events*", (route) => route.fulfill({ json: { connected: true, events: [
    ev("dentist", "Dentist", "21"),
    ev("lunch_1", "Staff lunch", "22", { series_id: "me@x.com:lunch" }),
    ev("choir_1", "Jr choir practice", "23", { id: `${CHOIR}:choir_1`, calendar_id: CHOIR, calendar_name: "Jr Choir", calendar_primary: false, series_id: `${CHOIR}:choir` }),
  ] } }));
}

test.beforeEach(async ({ context }) => {
  const call = await rest(context);
  await call("calendar_hides?scope=in.(event,series,calendar,show)", {}, "DELETE");
});

test("an event, a series or a whole calendar can be hidden from Events, and undone", async ({ page, context }) => {
  await mockGoogle(page);
  await page.goto("/events");

  await page.getByRole("button", { name: /Dentist/ }).click();
  await expect(page.getByRole("dialog").getByRole("button")).toHaveText(["", "Hide this event"]); // His own calendar is not offered.
  await page.getByRole("button", { name: "Hide this event" }).click();
  await expect(page.getByRole("button", { name: /Dentist/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: /Dentist/ })).toBeVisible();

  await page.getByRole("button", { name: /Staff lunch/ }).click();
  await page.getByRole("button", { name: "Hide it every time" }).click();
  await expect(page.getByRole("button", { name: /Staff lunch/ })).toHaveCount(0);

  await page.getByRole("button", { name: /Jr choir practice/ }).click();
  await page.getByRole("button", { name: "Hide the Jr Choir calendar" }).click();
  await expect(page.getByRole("button", { name: /Jr choir practice/ })).toHaveCount(0);

  const call = await rest(context);
  await expect.poll(async () => (await call<{ scope: string; key: string }>("calendar_hides?select=scope,key&order=scope,key")).map((h) => `${h.scope} ${h.key}`))
    .toEqual([`calendar ${CHOIR}`, "series me@x.com:lunch"]);

  // It stays hidden, and Today follows.
  await page.goto("/helm");
  await expect(page.getByRole("button", { name: /Dentist/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Staff lunch/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Jr choir practice/ })).toHaveCount(0);
});

test("Settings turns calendars on and off and brings hidden events back", async ({ page, context }, info) => {
  const call = await rest(context);
  await call("calendar_hides", { scope: "series", key: "me@x.com:lunch", label: "Staff lunch" });
  await page.route("**/rest/v1/user_integrations*", (route) => route.fulfill({ json: [{ id: "g1", scope: "https://www.googleapis.com/auth/calendar.readonly", updated_at: new Date().toISOString() }] }));
  await page.route("**/api/calendar/calendars", async (route) => {
    const rows = await call<{ scope: string; key: string }>("calendar_hides?select=scope,key");
    const has = (scope: string, key: string) => rows.some((r) => r.scope === scope && r.key === key);
    await route.fulfill({ json: { connected: true, calendars: [
      { id: "me@x.com", name: "Ryan", color: null, primary: true, shown: !has("calendar", "me@x.com") },
      { id: "holidays", name: "Holidays in United States", color: null, primary: false, shown: has("show", "holidays") },
      { id: CHOIR, name: "Jr Choir", color: null, primary: false, shown: !has("calendar", CHOIR) },
    ] } });
  });
  await page.goto("/settings#connections");

  const choir = page.getByRole("switch", { name: "Jr Choir" });
  await expect(choir).toBeChecked();
  await page.locator("label", { hasText: "Jr Choir" }).click();
  await expect(choir).not.toBeChecked();
  await page.locator("label", { hasText: "Holidays" }).click();
  await expect(page.getByRole("switch", { name: "Holidays in United States" })).toBeChecked();
  await expect.poll(async () => (await call<{ scope: string; key: string }>("calendar_hides?select=scope,key&order=scope,key")).map((h) => `${h.scope} ${h.key}`))
    .toEqual([`calendar ${CHOIR}`, "series me@x.com:lunch", "show holidays"]);

  await page.locator("#google-calendar").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/screens/calendar-choices-${info.project.name}.png` });

  await page.getByRole("button", { name: "Show Staff lunch again" }).click();
  await expect(page.getByText("Hidden events")).toHaveCount(0);
  await page.locator("label", { hasText: "Jr Choir" }).click();
  await expect(choir).toBeChecked();
  await expect.poll(async () => (await call<{ scope: string; key: string }>("calendar_hides?select=scope,key&order=scope,key")).map((h) => `${h.scope} ${h.key}`))
    .toEqual(["show holidays", `show ${CHOIR}`].sort());
});

test("Celebrate is gone: old links land on Today", async ({ page }) => {
  await page.goto("/celebrate");
  await expect(page).toHaveURL(/\/helm/);
  await expect(page.getByRole("link", { name: "Celebrate" })).toHaveCount(0);
});
