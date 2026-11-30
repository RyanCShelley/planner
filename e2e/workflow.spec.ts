import { expect, test, type Page } from "@playwright/test";

// Everyday workflow: area identity, Group by area, the side panel, and multi-line capture.
const uid = (p: string) => `${p} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);
const capture = (page: Page) => page.getByRole("dialog", { name: "Quick Capture" });
const taskPanel = (page: Page) => page.getByRole("dialog", { name: "Task", exact: true });

async function openCapture(page: Page) {
  await page.getByRole("button", { name: "Quick Capture", exact: true }).click();
  await expect(capture(page).getByRole("textbox", { name: "Task text" })).toBeVisible();
}

async function captureOne(page: Page, title: string, area?: string) {
  await openCapture(page);
  await capture(page).getByRole("textbox", { name: "Task text" }).fill(title);
  if (area) {
    await capture(page).getByRole("button", { name: /^Area:/ }).click();
    await capture(page).getByRole("button", { name: area, exact: true }).click();
    await expect(capture(page).getByRole("button", { name: `Area: ${area}` })).toBeVisible();
  }
  await capture(page).getByRole("button", { name: "Save to Inbox" }).click();
  await expect(capture(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
}

test("Inbox shows each task's area and groups by area with Unassigned last, remembered after reload", async ({ page }, info) => {
  const faithTask = uid("Read Psalm 23");
  const looseTask = uid("Loose end");
  await page.goto("/inbox");
  await captureOne(page, faithTask, "Faith");
  await captureOne(page, looseTask);

  // Flat list: the row carries the area's icon, color and name.
  const faithRow = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: faithTask, exact: true }) });
  await expect(faithRow.getByText("Faith", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "By area" }).click();
  const faithGroup = page.getByRole("region", { name: "Faith", exact: true });
  const unassigned = page.getByRole("region", { name: "Unassigned", exact: true });
  await expect(faithGroup.getByRole("button", { name: faithTask, exact: true })).toBeVisible();
  await expect(unassigned.getByRole("button", { name: looseTask, exact: true })).toBeVisible();
  // The heading supplies the area, so the row does not repeat it.
  await expect(faithGroup.getByRole("listitem").filter({ hasText: faithTask }).getByText("Faith", { exact: true })).toHaveCount(0);
  // Unassigned comes after every area group.
  const order = await page.getByRole("region").evaluateAll((sections) => sections.map((s) => s.getAttribute("aria-label")));
  expect(order.indexOf("Unassigned")).toBe(order.filter((name) => name !== "Helm suggestions").length - 1);

  await page.reload();
  await expect(page.getByRole("button", { name: "By area" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "Faith", exact: true }).getByRole("button", { name: faithTask, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("region", { name: "Faith", exact: true })).toHaveCount(0);

  // A title click opens details and never completes the task.
  await page.getByRole("button", { name: faithTask, exact: true }).click();
  await expect(taskPanel(page).getByRole("textbox", { name: "Title" })).toHaveValue(faithTask);
  await taskPanel(page).getByRole("button", { name: "Close task" }).click();
  await expect(page.getByRole("checkbox", { name: `Mark ${faithTask} complete`, exact: true })).not.toBeChecked();
  if (info.project.name === "mac") await page.screenshot({ path: "test-results/screens/mac-inbox-grouped.png" });
  await noErrors(page);
});

test("Today groups by area and keeps times on timed tasks", async ({ page }) => {
  const timed = uid("Call the bank");
  await page.goto("/inbox");
  await openCapture(page);
  await capture(page).getByRole("textbox", { name: "Task text" }).fill(timed);
  await capture(page).getByRole("button", { name: /^Area:/ }).click();
  await capture(page).getByRole("button", { name: "Family", exact: true }).click();
  await capture(page).getByRole("button", { name: /^Schedule:/ }).click();
  await capture(page).getByLabel("Choose time", { exact: true }).click();
  await capture(page).getByLabel("Time", { exact: true }).fill("15:30");
  await capture(page).getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(page.getByText("Task scheduled for Today")).toBeVisible();
  // Scheduled, so it leaves the Inbox.
  await expect(page.getByRole("button", { name: timed, exact: true })).toHaveCount(0);

  await page.goto("/actions");
  await page.getByRole("button", { name: "By area" }).click();
  const family = page.getByRole("region", { name: "Family", exact: true });
  await expect(family.getByRole("button", { name: timed, exact: true }).getByText("3:30pm", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("region", { name: "Timed", exact: true }).getByRole("button", { name: timed, exact: true })).toBeVisible();
  await noErrors(page);
});

test("capture saves several tasks from one draft, with a preview of the split", async ({ page }, info) => {
  const a = uid("Buy stamps");
  const b = uid("Return library book");
  const c = uid("Book dentist");
  await page.goto("/inbox");
  await openCapture(page);
  const draft = capture(page).getByRole("textbox", { name: "Task text" });
  if (info.project.name === "mac") {
    await draft.fill(a);
    await draft.press("Shift+Enter");
    await draft.pressSequentially(b);
    await draft.press("Shift+Enter");
    await draft.pressSequentially(`  ${c}  `);
    await draft.press("Shift+Enter");
  } else {
    await draft.fill(`${a}\n${b}\n\n- ${c}\n`);
  }
  await expect(capture(page).getByText("3 tasks will be saved")).toBeVisible();
  await expect(capture(page).getByRole("list", { name: "Tasks to save" }).getByRole("listitem")).toHaveText([a, b, c]);
  await capture(page).getByRole("button", { name: "Save 3 tasks" }).click();
  await expect(page.getByText("Saved 3 tasks to Inbox")).toBeVisible();
  for (const title of [a, b, c]) await expect(page.getByRole("button", { name: title, exact: true })).toHaveCount(1);

  if (info.project.name === "mac") {
    // Title-only capture is one keystroke on a Mac.
    const quick = uid("Quick one");
    await openCapture(page);
    await capture(page).getByRole("textbox", { name: "Task text" }).fill(quick);
    await capture(page).getByRole("textbox", { name: "Task text" }).press("Enter");
    await expect(page.getByRole("button", { name: quick, exact: true })).toBeVisible();
  }
  await noErrors(page);
});

test("a failed save keeps the draft, and retrying does not create duplicates", async ({ page }) => {
  const title = uid("Renew passport");
  await page.goto("/inbox");
  await openCapture(page);
  await capture(page).getByRole("textbox", { name: "Task text" }).fill(title);

  // The write reaches the database but the response is lost.
  let failed = false;
  await page.route("**/rest/v1/items**", async (route) => {
    if (route.request().method() !== "POST" || failed) return route.fallback();
    failed = true;
    await route.fetch();
    await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "Network hiccup" }) });
  });
  await capture(page).getByRole("button", { name: "Save to Inbox" }).click();
  await expect(capture(page).getByRole("alert")).toContainText("Your draft is still here");
  await expect(capture(page).getByRole("textbox", { name: "Task text" })).toHaveValue(title);

  await capture(page).getByRole("button", { name: "Save to Inbox" }).click();
  await expect(capture(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: title, exact: true })).toHaveCount(1);
});

test("voice adds an editable transcript to the draft, and a denied microphone keeps the draft", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__micAllowed = false;
    class FakeRecorder {
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["x"], { type: "audio/webm" }) }); this.onstop?.(); }
    }
    w.MediaRecorder = FakeRecorder;
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: async () => {
        if (!w.__micAllowed) throw new DOMException("denied", "NotAllowedError");
        return { getTracks: () => [] };
      } },
    });
  });
  const first = uid("Text before voice");
  await page.route("**/api/ai/transcribe", (route) => route.fulfill({ json: { text: "Call Sam about Friday. Order printer ink." } }));
  // No cleanup available: the raw sentences are used as they are.
  await page.route("**/api/ai/clean-dictation", (route) => route.fulfill({ json: { lines: [] } }));
  await page.goto("/inbox");
  await openCapture(page);
  const draft = capture(page).getByRole("textbox", { name: "Task text" });
  await draft.fill(first);
  await capture(page).getByRole("textbox", { name: "Notes and links" }).fill("Context from the call");

  await capture(page).getByRole("button", { name: "Start voice recording" }).click();
  await expect(capture(page).getByRole("alert")).toContainText("Microphone unavailable");
  await expect(draft).toHaveValue(first);

  await page.evaluate(() => { (window as unknown as Record<string, unknown>).__micAllowed = true; });
  await capture(page).getByRole("button", { name: "Start voice recording" }).click();
  await capture(page).getByRole("button", { name: "Stop recording" }).click();
  await expect(draft).toHaveValue(`${first}\nCall Sam about Friday\nOrder printer ink`);
  await expect(capture(page).getByText("3 tasks will be saved")).toBeVisible();

  // The transcript is editable before saving: drop the last line.
  await draft.fill(`${first}\nCall Sam about Friday`);
  await expect(capture(page).getByText("2 tasks will be saved")).toBeVisible();
  await expect(capture(page).getByRole("textbox", { name: "Notes and links" })).toHaveText("Context from the call");
  await capture(page).getByRole("button", { name: "Save 2 tasks" }).click();
  await expect(page.getByRole("button", { name: first, exact: true })).toBeVisible();
  await noErrors(page);
});

test("photo lines land in the draft for review before saving", async ({ page }) => {
  const one = uid("Milk");
  const two = uid("Eggs");
  await page.route("**/api/ai/extract-image", (route) => route.fulfill({ json: { lines: [one, two] } }));
  await page.goto("/inbox");
  await openCapture(page);
  await capture(page).getByLabel("Upload photo list").setInputFiles({ name: "list.png", mimeType: "image/png", buffer: Buffer.from("png") });
  await expect(capture(page).getByRole("textbox", { name: "Task text" })).toHaveValue(`${one}\n${two}`);
  await expect(capture(page).getByText("2 tasks will be saved")).toBeVisible();
  await capture(page).getByRole("button", { name: "Save 2 tasks" }).click();
  await expect(page.getByRole("button", { name: two, exact: true })).toBeVisible();
});

test("a link added in capture and in details survives saving and reopening", async ({ page }) => {
  const title = uid("Read article");
  await page.goto("/inbox");
  await openCapture(page);
  await capture(page).getByRole("textbox", { name: "Task text" }).fill(title);
  await capture(page).getByRole("button", { name: "Link URL" }).click();
  await capture(page).getByRole("textbox", { name: "Link URL" }).fill("example.com/first");
  await capture(page).getByRole("button", { name: "Add link" }).click();
  await capture(page).getByRole("button", { name: "Save to Inbox" }).click();

  await page.getByRole("button", { name: title, exact: true }).click();
  const notes = taskPanel(page).getByRole("textbox", { name: "Task notes" });
  await expect(notes.locator('a[href="https://example.com/first"]')).toBeVisible();
  await notes.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await taskPanel(page).getByRole("button", { name: "Link URL" }).click();
  await taskPanel(page).getByRole("textbox", { name: "Link URL" }).fill("https://example.org/second");
  await taskPanel(page).getByRole("button", { name: "Add link" }).click();
  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/items") && r.request().method() === "PATCH");
  await taskPanel(page).getByRole("button", { name: "Save", exact: true }).click();
  await saved;

  await page.reload();
  await page.getByRole("button", { name: title, exact: true }).click();
  await expect(notes.locator('a[href="https://example.com/first"]')).toBeVisible();
  await expect(notes.locator('a[href="https://example.org/second"]')).toBeVisible();
  await notes.locator('a[href="https://example.org/second"]').click();
  await expect(taskPanel(page).getByRole("link", { name: "Open link" })).toHaveAttribute("href", "https://example.org/second");
  await noErrors(page);
});

test("on a Mac, Inbox sits beside the calendar, details pop up as a card, and the list stays usable", async ({ page }, info) => {
  test.skip(info.project.name !== "mac", "Desktop layout; iPhone uses a sheet.");
  const first = uid("Panel first");
  const second = uid("Panel second");
  await page.goto("/inbox");
  await expect(page.getByRole("button", { name: "Next day" })).toBeVisible();
  await captureOne(page, first);
  await captureOne(page, second);

  const firstButton = page.getByRole("button", { name: first, exact: true });
  await firstButton.click();
  await expect(taskPanel(page).getByRole("textbox", { name: "Title" })).toHaveValue(first);
  await expect(taskPanel(page).getByRole("textbox", { name: "Title" })).toBeFocused();
  await expect(page.locator('li[aria-current="true"]')).toContainText(first);

  // The list is still visible and clickable beside the panel.
  const box = await page.getByRole("button", { name: second, exact: true }).boundingBox();
  const panelBox = await taskPanel(page).boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(panelBox!.x);
  await page.getByRole("button", { name: second, exact: true }).click();
  await expect(taskPanel(page).getByRole("textbox", { name: "Title" })).toHaveValue(second);
  await expect(page.locator('li[aria-current="true"]')).toContainText(second);
  await page.screenshot({ path: "test-results/screens/mac-task-panel.png" });

  // Esc closes and returns focus to the row.
  await page.keyboard.press("Escape");
  await expect(taskPanel(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: second, exact: true })).toBeFocused();

  // Quick Capture opens in the same place; opening a task swaps it out.
  await page.keyboard.press("ControlOrMeta+k");
  await expect(capture(page).getByRole("textbox", { name: "Task text" })).toBeFocused();
  // Capture keeps the full-height right panel; details float as a card over the calendar.
  const captureBox = await capture(page).boundingBox();
  expect(Math.round(captureBox!.x + captureBox!.width)).toBe(1440);
  expect(panelBox!.y).toBeGreaterThan(40);
  await page.screenshot({ path: "test-results/screens/mac-capture-panel.png" });
  await firstButton.click();
  await expect(capture(page)).toHaveCount(0);
  await expect(taskPanel(page).getByRole("textbox", { name: "Title" })).toHaveValue(first);
  await taskPanel(page).getByRole("button", { name: "Close task" }).click();
  await expect(firstButton).toBeFocused();
  await noErrors(page);
});

test("dictation is cleaned up, the original is one tap away, and Organize sorts just the new tasks", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    class FakeRecorder {
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["x"], { type: "audio/webm" }) }); this.onstop?.(); }
    }
    w.MediaRecorder = FakeRecorder;
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
  });
  const call = uid("Call Sam about Friday");
  const ink = uid("Order printer ink");
  const raw = `Um so I gotta like call Sam about Friday. And uh order printer ink.`;
  await page.route("**/api/ai/transcribe", (route) => route.fulfill({ json: { text: raw } }));
  await page.route("**/api/ai/clean-dictation", (route) => route.fulfill({ json: { lines: [call, ink] } }));
  let organized: string[] = [];
  await page.route("**/api/ai/triage-batch", async (route) => {
    const body = route.request().postDataJSON() as { items: { id: string; title: string }[] };
    organized = body.items.map((item) => item.title);
    await route.fulfill({ json: { suggestions: body.items.map((item) => ({ id: item.id, type: "task", area: "Faith", project: null, reason: "test" })) } });
  });

  await page.goto("/inbox");
  await openCapture(page);
  const draft = capture(page).getByRole("textbox", { name: "Task text" });
  await capture(page).getByRole("button", { name: "Start voice recording" }).click();
  await capture(page).getByRole("button", { name: "Stop recording" }).click();
  await expect(draft).toHaveValue(`${call}\n${ink}`);
  await expect(capture(page).getByText("Helm cleaned up your dictation.")).toBeVisible();

  // Back to exactly what was said, then to the cleaned version again.
  await capture(page).getByRole("button", { name: "Show original" }).click();
  await expect(draft).toHaveValue("Um so I gotta like call Sam about Friday\nAnd uh order printer ink");
  await capture(page).getByRole("button", { name: "Show cleaned up" }).click();
  await expect(draft).toHaveValue(`${call}\n${ink}`);

  // Organize saves both, then asks Helm about only those two.
  await capture(page).getByRole("button", { name: "Organize" }).click();
  await expect(page.getByRole("button", { name: call, exact: true })).toBeVisible();
  await expect.poll(() => organized.sort()).toEqual([call, ink].sort());
  await noErrors(page);
});
