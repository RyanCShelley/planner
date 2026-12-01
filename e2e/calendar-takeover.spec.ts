import { expect, test, type Page } from "@playwright/test";
import { localToday } from "./helpers";

// A Google event managed as a Helm slot shows once (the slot), never twice; events Ryan doesn't need
// (a colleague's OOO, the daily "Home" working location) can be hidden in Helm only; his own solo events
// can be deleted from Google once Helm may edit his calendar. Google itself is mocked here.

// Hides are saved per user, so each test gets its own calendar ids.
let stamp = "";
let ME = "";
let TEAM = "";
test.beforeEach(() => {
  stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  ME = `me-${stamp}@x.com`;
  TEAM = `team-${stamp}@group.calendar.google.com`;
});

function at(hour: number, min = 0) {
  const t = localToday();
  // America/New_York in December is UTC-5.
  return `${t}T${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}:00-05:00`;
}

function events() {
  const t = localToday();
  return [
    { id: `${ME}:home_${stamp}`, title: "Home", start: t, end: t, all_day: true, calendar_id: ME, calendar_name: "Ryan", calendar_primary: true, series_id: `${ME}:home`, color: "#3a9e8f" },
    { id: `${ME}:deep_${stamp}`, title: "Deep", start: at(10), end: at(13), all_day: false, calendar_id: ME, calendar_name: "Ryan", calendar_primary: true, series_id: `${ME}:deep`, color: "#3a9e8f", can_delete: true, can_edit: true },
    { id: `${ME}:content_${stamp}`, title: "Content Creation", start: at(14, 30), end: at(16), all_day: false, calendar_id: ME, calendar_name: "Ryan", calendar_primary: true, series_id: null, color: "#3a9e8f", can_delete: true, can_edit: true },
    { id: `${TEAM}:ooo_${stamp}`, title: "Beth OOO", start: at(9, 30), end: at(13, 30), all_day: false, calendar_id: TEAM, calendar_name: "SMA Team", series_id: null, color: "#8f7ee8" },
    { id: `${ME}:allred_${stamp}`, title: "AllRed <> SMA", start: at(13), end: at(14), all_day: false, calendar_id: ME, calendar_name: "Ryan", calendar_primary: true, series_id: null, color: "#3a9e8f", meeting: true, can_edit: false },
  ];
}

async function mockGoogle(page: Page, canWrite: boolean) {
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  let list = events();
  await page.route("**/api/calendar/events**", (route) => route.fulfill({ json: { connected: true, can_write: canWrite, events: list } }));
  await page.route("**/api/calendar/event/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().postDataJSON();
    writes.push({ path, body });
    if (!canWrite) return route.fulfill({ status: 403, json: { detail: "calendar_write_needed" } });
    if (path.endsWith("/delete")) list = list.filter((e) => e.id !== body.id);
    return route.fulfill({ json: { ok: true } });
  });
  return writes;
}

const cal = (page: Page) => page.locator("[data-calendar]");

/** Today on iPhone opens on its task list; the calendar is the second tab. */
async function openToday(page: Page, project: string) {
  await page.goto("/actions");
  if (project === "mac") await page.locator("[data-calendar] .overflow-y-auto").first().evaluate((el) => { el.scrollTop = 9 * 64; });
  if (project === "iphone") await page.getByRole("radio", { name: "Calendar" }).or(page.getByRole("button", { name: "Calendar", exact: true })).first().click();
}
const shot = (page: Page, name: string, project: string) =>
  page.screenshot({ path: `test-results/screens/calendar-takeover/${project}-${name}.png` });

test("Manage as Helm Slot replaces the Google event instead of adding a second one", async ({ page }, info) => {
  test.skip(info.project.name !== "mac", "Grid view; iPhone is covered by the agenda test below");
  const writes = await mockGoogle(page, true);
  await openToday(page, info.project.name);
  const grid = cal(page);
  await expect(grid.getByRole("button", { name: /Content Creation/ })).toHaveCount(1);

  await grid.getByRole("button", { name: /Content Creation/ }).click();
  await expect(page.getByText("Hide in Helm")).toBeVisible();
  await expect(page.getByRole("button", { name: /All from Ryan/ })).toHaveCount(0); // never hide your own calendar wholesale
  await expect(page.getByRole("button", { name: "Delete from Google" })).toBeVisible();
  await shot(page, "1-event-popover", info.project.name);

  await page.getByRole("button", { name: "+ Manage as Helm Slot" }).click();
  await expect(page.getByText(/replaces the Google event in Helm/)).toBeVisible();
  await page.getByPlaceholder("Slot name…").fill(`Content Creation ${stamp}`);
  await shot(page, "2-take-over", info.project.name);
  await page.getByRole("button", { name: /Save|Create/ }).last().click();

  // One block at 2:30, the Helm slot; the Google copy is no longer drawn.
  await expect(grid.getByRole("button", { name: new RegExp(`Content Creation ${stamp}`) })).toHaveCount(1);
  await expect(grid.getByRole("button", { name: /^Content Creation 2:30pm/ })).toHaveCount(0);
  await expect.poll(() => writes.filter((w) => w.path.endsWith("/move")).length).toBe(1); // renamed on Google too
  await shot(page, "3-taken-over", info.project.name);

  // Leave the shared test user's calendar clean for the next tests.
  await grid.getByRole("button", { name: new RegExp(`Content Creation ${stamp}`) }).click();
  await page.getByRole("button", { name: "Delete Slot" }).click();
  await expect(grid.getByRole("button", { name: new RegExp(`Content Creation ${stamp}`) })).toHaveCount(0);
  await expect(grid.getByRole("button", { name: /^Content Creation 2:30pm/ })).toHaveCount(1); // the Google event is back
});

test("hide a colleague's calendar and a repeating all-day entry, then bring them back", async ({ page }, info) => {
  test.skip(info.project.name !== "mac", "Grid view");
  await mockGoogle(page, true);
  await openToday(page, info.project.name);
  const grid = cal(page);

  await grid.getByRole("button", { name: /Beth OOO/ }).click();
  await page.getByRole("button", { name: "All from SMA Team" }).click();
  await expect(grid.getByRole("button", { name: /Beth OOO/ })).toHaveCount(0);

  await grid.getByRole("button", { name: "Home" }).first().click();
  await page.getByRole("button", { name: "Every occurrence" }).click();
  await expect(grid.getByRole("button", { name: "Home" })).toHaveCount(0);
  await expect(grid.getByRole("button", { name: "2 hidden" })).toBeVisible();
  await shot(page, "4-hidden", info.project.name);

  await grid.getByRole("button", { name: "2 hidden" }).click();
  await expect(grid.getByRole("button", { name: /Beth OOO/ })).toBeVisible();
  await shot(page, "5-show-hidden", info.project.name);
  await grid.getByRole("button", { name: /Beth OOO/ }).click();
  await expect(page.getByText(/Hidden in Helm \(all of SMA Team\)/)).toBeVisible();
  await page.getByRole("button", { name: "Unhide" }).click();
  await grid.getByRole("button", { name: "Hide hidden" }).click();
  await expect(grid.getByRole("button", { name: /Beth OOO/ })).toBeVisible();
  await expect(grid.getByRole("button", { name: "Home" })).toHaveCount(0);
});

test("delete my own event from Google; meetings can only be hidden", async ({ page }, info) => {
  test.skip(info.project.name !== "mac", "Grid view");
  const writes = await mockGoogle(page, true);
  await openToday(page, info.project.name);
  const grid = cal(page);

  await grid.getByRole("button", { name: /AllRed <> SMA/ }).click();
  await expect(page.getByRole("button", { name: "Delete from Google" })).toHaveCount(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();

  await grid.getByRole("button", { name: /^Deep/ }).click();
  await page.getByRole("button", { name: "Delete from Google" }).click();
  await expect(page.getByText("Delete this occurrence from Google Calendar?")).toBeVisible();
  await shot(page, "6-confirm-delete", info.project.name);
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(grid.getByRole("button", { name: /^Deep/ })).toHaveCount(0);
  expect(writes.some((w) => w.path.endsWith("/delete") && w.body.id === `${ME}:deep_${stamp}`)).toBe(true);
});

test("before Ryan signs in again, Helm asks to be allowed to edit Google Calendar", async ({ page }, info) => {
  await mockGoogle(page, false);
  await openToday(page, info.project.name);
  const grid = cal(page);
  if (info.project.name === "iphone") {
    // The agenda row for the Google event (other tests may leave tasks with "Deep" in the title).
    await grid.getByRole("button", { name: /10am\s*Deep\s*Calendar/ }).click();
  } else {
    await grid.getByRole("button", { name: /^Deep/ }).click();
  }
  await expect(page.getByRole("button", { name: "Allow editing" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete from Google" })).toHaveCount(0);
  await shot(page, "7-allow-editing", info.project.name);
});

test("iPhone: hide from the agenda and see the cleaner day", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone", "Agenda is the iPhone view");
  await mockGoogle(page, true);
  await openToday(page, info.project.name);
  const grid = cal(page);
  await shot(page, "1-agenda-before", info.project.name);
  await grid.getByRole("button", { name: /Beth OOO/ }).click();
  await shot(page, "2-event-sheet", info.project.name);
  await page.getByRole("button", { name: "All from SMA Team" }).click();
  await grid.getByRole("button", { name: /Home/ }).click();
  await page.getByRole("button", { name: "Every occurrence" }).click();
  await expect(grid.getByRole("button", { name: /Beth OOO/ })).toHaveCount(0);
  await expect(grid.getByRole("button", { name: "2 hidden" })).toBeVisible();
  await shot(page, "3-agenda-after", info.project.name);
});
