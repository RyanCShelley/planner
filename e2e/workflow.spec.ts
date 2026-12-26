import { expect, test, type Page } from "@playwright/test";
import { openCapture as openQuickCapture } from "./helpers";

// Everyday workflow: the side panel and multi-line capture.
const uid = (p: string) => `${p} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const noErrors = async (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);
const capture = (page: Page) => page.getByRole("dialog", { name: "Quick Capture" });
const taskPanel = (page: Page) => page.getByRole("dialog", { name: "Task", exact: true });

async function openCapture(page: Page) {
  await openQuickCapture(page);
  await expect(capture(page).getByRole("textbox", { name: "Task text" })).toBeVisible();
}

async function captureOne(page: Page, title: string, area?: string) {
  await openCapture(page);
  await capture(page).getByRole("textbox", { name: "Task text" }).fill(title);
  if (area) {
    await capture(page).getByRole("button", { name: /^More options/ }).click();
    await capture(page).getByRole("button", { name: /^Area:/ }).click();
    await capture(page).getByRole("button", { name: area, exact: true }).click();
    await expect(capture(page).getByRole("button", { name: `Area: ${area}` })).toBeVisible();
  }
  await capture(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(capture(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
}

test("capture saves several tasks from one draft, with a preview of the split", async ({ page }, info) => {
  const a = uid("Buy stamps");
  const b = uid("Return library book");
  const c = uid("Book dentist");
  await page.goto("/actions?show=nodate");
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
  await expect(page.getByText("Saved 3 tasks, no date yet")).toBeVisible();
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
  await page.goto("/actions?show=nodate");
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
  await capture(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(capture(page).getByRole("alert")).toContainText("Your draft is still here");
  await expect(capture(page).getByRole("textbox", { name: "Task text" })).toHaveValue(title);

  await capture(page).getByRole("button", { name: "Save", exact: true }).click();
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
  await page.goto("/actions?show=nodate");
  await openCapture(page);
  const draft = capture(page).getByRole("textbox", { name: "Task text" });
  await draft.fill(first);
  await capture(page).getByRole("button", { name: /^More options/ }).click();
  await capture(page).getByRole("textbox", { name: "Notes and links" }).fill("Context from the call");

  await capture(page).getByRole("button", { name: "Start voice recording" }).click();
  await expect(capture(page).getByRole("alert")).toContainText("The microphone is turned off for helm.");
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
  await page.goto("/actions?show=nodate");
  await openCapture(page);
  await capture(page).getByLabel("Upload photo list").setInputFiles({ name: "list.png", mimeType: "image/png", buffer: Buffer.from("png") });
  await expect(capture(page).getByRole("textbox", { name: "Task text" })).toHaveValue(`${one}\n${two}`);
  await expect(capture(page).getByText("2 tasks will be saved")).toBeVisible();
  await capture(page).getByRole("button", { name: "Save 2 tasks" }).click();
  await expect(page.getByRole("button", { name: two, exact: true })).toBeVisible();
});

test("a link added in capture and in details survives saving and reopening", async ({ page }) => {
  const title = uid("Read article");
  await page.goto("/actions?show=nodate");
  await openCapture(page);
  await capture(page).getByRole("textbox", { name: "Task text" }).fill(title);
  await capture(page).getByRole("button", { name: /^More options/ }).click();
  await capture(page).getByRole("button", { name: "Link URL" }).click();
  await capture(page).getByRole("textbox", { name: "Link URL" }).fill("example.com/first");
  await capture(page).getByRole("button", { name: "Add link" }).click();
  await capture(page).getByRole("button", { name: "Save", exact: true }).click();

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

test("on a Mac, details pop up as a card beside the task list, and the list stays usable", async ({ page }, info) => {
  test.skip(info.project.name !== "mac", "Desktop layout; iPhone uses a sheet.");
  const first = uid("Panel first");
  const second = uid("Panel second");
  await page.goto("/actions?show=nodate");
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
  // Capture keeps the full-height right panel; details float as a card.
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

test("dictation is cleaned up, the original is one tap away, and both lines save as tasks", async ({ page }) => {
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
  await page.goto("/actions?show=nodate");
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

  // One Save; there is no separate Organize button or Save-as menu any more (2026-12-15).
  await expect(capture(page).getByRole("button", { name: "Organize" })).toHaveCount(0);
  await expect(capture(page).getByRole("combobox", { name: "Save as" })).toHaveCount(0);
  await capture(page).getByRole("button", { name: "Save 2 tasks" }).click();
  await expect(page.getByRole("button", { name: call, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: ink, exact: true })).toBeVisible();
  await noErrors(page);
});
