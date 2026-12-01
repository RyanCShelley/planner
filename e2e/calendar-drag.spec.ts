import { expect, test, type Page } from "@playwright/test";
import { localToday, rest } from "./helpers";

// Like Google Calendar: drag an event or slot to a new time, or pull its bottom edge to make it longer or
// shorter. Ryan's own Google events are moved on Google too (mocked here); meetings with others don't move.
// On iPhone (and on a Mac, too) the event card has start and end times to type.

let stamp = "";
let slotSyncs: { block_id: string; gcal_event_id: string | null }[] = [];
let ME = "";
test.beforeEach(() => {
  stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  ME = `me-${stamp}@x.com`;
});

const at = (hour: number, min = 0) => `${localToday()}T${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}:00-05:00`;

async function mockGoogle(page: Page) {
  const moves: Record<string, unknown>[] = [];
  const events = [
    { id: `${ME}:deep_${stamp}`, title: "Deep", start: at(10), end: at(11), all_day: false, calendar_id: ME, calendar_name: "Ryan", calendar_primary: true, color: "#3a9e8f", can_edit: true, can_delete: true },
    { id: `${ME}:mtg_${stamp}`, title: "AllRed <> SMA", start: at(13), end: at(14), all_day: false, calendar_id: ME, calendar_name: "Ryan", calendar_primary: true, color: "#3a9e8f", meeting: true, can_edit: false },
  ];
  await page.route("**/api/calendar/events**", (route) => route.fulfill({ json: { connected: true, can_write: true, events } }));
  await page.route("**/api/calendar/event/move", (route) => {
    moves.push(route.request().postDataJSON());
    return route.fulfill({ json: { moved: true } });
  });
  slotSyncs = [];
  await page.route("**/api/calendar/slot-sync", (route) => {
    slotSyncs.push(route.request().postDataJSON());
    return route.fulfill({ json: { synced: true } });
  });
  return moves;
}

async function openToday(page: Page, project: string) {
  await page.goto("/actions");
  if (project === "iphone") await page.getByRole("radio", { name: "Calendar" }).or(page.getByRole("button", { name: "Calendar", exact: true })).first().click();
  else await page.locator("[data-calendar] .overflow-y-auto").first().evaluate((el) => { el.scrollTop = 9 * 64; });
}

/** Drag from the middle (or the bottom edge) of an element down by `dy` pixels, in small steps like a hand. */
async function dragDown(page: Page, sel: string, dy: number, edge = false) {
  const box = (await page.locator(sel).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = edge ? box.y + box.height - 3 : box.y + 12;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + dy / 2, { steps: 5 });
  await page.mouse.move(x, y + dy, { steps: 5 });
  return { x, y: y + dy, up: () => page.mouse.up() };
}

const shot = (page: Page, name: string, project: string) =>
  page.screenshot({ path: `test-results/screens/calendar-drag/${project}-${name}.png` });

test.describe("Mac: drag and resize on the grid", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "mac", "Mouse drag is the Mac interaction"));

  test("drag my own Google event from 10 to 11; Google gets the new time; Undo puts it back", async ({ page }, info) => {
    const moves = await mockGoogle(page);
    await openToday(page, info.project.name);
    const sel = `[data-event="${ME}:deep_${stamp}"]`;
    await expect(page.locator(sel)).toContainText("10am – 11am");

    const d = await dragDown(page, sel, 64);
    await expect(page.locator(sel)).toContainText("11am – 12pm"); // drawn where it will land, while dragging
    await shot(page, "1-dragging", info.project.name);
    await d.up();

    await expect.poll(() => moves.length).toBe(1);
    expect(moves[0]).toMatchObject({ id: `${ME}:deep_${stamp}`, date: localToday(), start_time: "11:00", length_min: 60 });
    await expect(page.getByText("Deep: 11am – 12pm")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0); // a drag doesn't open the card
    await shot(page, "2-moved", info.project.name);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator(sel)).toContainText("10am – 11am");
    await expect.poll(() => moves.length).toBe(2);
    expect(moves[1]).toMatchObject({ start_time: "10:00", length_min: 60 });
  });

  test("pull the bottom edge of a Helm slot to make it longer, then shorter", async ({ page, context }, info) => {
    await mockGoogle(page);
    const call = await rest(context);
    const [slot] = await call<{ id: string }>("blocks", { date: localToday(), name: "Write chapter 3", start_time: "15:00:00", length_min: 60, part_of_day: "afternoon" });
    await openToday(page, info.project.name);
    const sel = `[data-block="${slot.id}"]`;
    await expect(page.locator(sel)).toContainText("3pm – 4pm");

    let d = await dragDown(page, sel, 32, true); // half an hour longer
    await expect(page.locator(sel)).toContainText("3pm – 4:30pm");
    await shot(page, "3-resizing", info.project.name);
    await d.up();
    await expect.poll(async () => (await call<{ length_min: number }>(`blocks?id=eq.${slot.id}&select=length_min`))[0].length_min).toBe(90);
    await expect.poll(() => slotSyncs.filter((x) => x.block_id === slot.id).length).toBe(1); // its busy block on Google follows

    d = await dragDown(page, sel, -48, true); // 45 minutes shorter
    await d.up();
    await expect.poll(async () => (await call<{ length_min: number; start_time: string }>(`blocks?id=eq.${slot.id}&select=length_min,start_time`))[0])
      .toMatchObject({ length_min: 45, start_time: "15:00:00" });
    await expect(page.locator(sel)).toContainText("3pm – 3:45pm");
  });

  test("a meeting with other people doesn't move; clicking it still opens the card", async ({ page }, info) => {
    const moves = await mockGoogle(page);
    await openToday(page, info.project.name);
    const sel = `[data-event="${ME}:mtg_${stamp}"]`;
    const d = await dragDown(page, sel, 64);
    await d.up();
    await expect(page.locator(sel)).toContainText("1pm – 2pm");
    expect(moves).toHaveLength(0);
    await page.locator(sel).click();
    await expect(page.getByRole("button", { name: "+ Manage as Helm Slot" })).toBeVisible();
    await expect(page.getByLabel("Starts")).toHaveCount(0);
  });
});

test("type new start and end times in the event card", async ({ page }, info) => {
  const moves = await mockGoogle(page);
  await openToday(page, info.project.name);
  const cal = page.locator("[data-calendar]");
  if (info.project.name === "iphone") await cal.getByRole("button", { name: /10am\s*Deep\s*Calendar/ }).click();
  else await page.locator(`[data-event="${ME}:deep_${stamp}"]`).click();
  await page.getByLabel("Starts").fill("08:30");
  await page.getByLabel("Ends").fill("10:00");
  await shot(page, "4-card-times", info.project.name);
  await page.getByRole("button", { name: "Save time" }).click();
  await expect.poll(() => moves.length).toBe(1);
  expect(moves[0]).toMatchObject({ start_time: "08:30", length_min: 90 });
  await expect(page.getByText("Deep: 8:30am – 10am")).toBeVisible();
});

test("a new slot goes on Google Calendar as busy, and deleting it takes it off", async ({ page }, info) => {
  test.skip(info.project.name !== "mac", "Grid click-to-create is the Mac view");
  await mockGoogle(page);
  await openToday(page, info.project.name);
  // Click an empty spot at 4pm on today's column.
  const col = page.locator(`[data-day="${localToday()}"]`);
  const box = (await col.boundingBox())!;
  await page.mouse.click(box.x + box.width - 10, box.y + 16 * 64 + 8); // the column scrolls with the grid, so its box is already in page terms
  await page.getByPlaceholder("Slot name…").fill(`Gym ${stamp}`);
  await page.getByRole("button", { name: "Save Slot" }).click();
  const slot = page.locator("[data-block]", { hasText: `Gym ${stamp}` });
  await expect(slot).toBeVisible();
  const id = await slot.getAttribute("data-block");
  await expect.poll(() => slotSyncs.filter((x) => x.block_id === id).length).toBe(1);

  await slot.click();
  await page.getByRole("button", { name: "Delete Slot" }).click();
  await expect(slot).toHaveCount(0);
  await expect.poll(() => slotSyncs.filter((x) => x.block_id === id).length).toBe(2);
});
