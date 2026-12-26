import { expect, test, type Page, type Route } from "@playwright/test";
import { localToday, openCapture, openNote, rest, uid } from "./helpers";

// Voice capture (Ryan, 2026-12-26: "isn't working" on his iPhone). Every microphone must send the recording as what it
// really is, say what went wrong in plain words, and keep the recording until its words are written down.
test.use({
  permissions: ["microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

/** A recorder that behaves like iPhone Safari's: MP4 audio, handed over in one piece when it stops. */
async function likeIphone(page: Page) {
  await page.addInitScript(() => {
    class SafariRecorder {
      static isTypeSupported = (t: string) => t.startsWith("audio/mp4");
      state = "inactive";
      mimeType = "audio/mp4";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        const bytes = new Uint8Array(64);
        bytes.set([0, 0, 0, 28, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x35]); // ....ftypiso5
        setTimeout(() => {
          this.ondataavailable?.({ data: new Blob([bytes], { type: "audio/mp4" }) });
          this.onstop?.();
        });
      }
    }
    Object.assign(window, { MediaRecorder: SafariRecorder });
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
  });
}

/** Answers the transcription calls in turn (the last one repeats) and notes the file name each was sent with. */
async function answers(page: Page, ...replies: Parameters<Route["fulfill"]>[0][]) {
  const names: string[] = [];
  await page.route("**/api/ai/transcribe", async (route) => {
    names.push(/filename="([^"]*)"/.exec(route.request().postDataBuffer()?.toString("latin1") ?? "")?.[1] ?? "");
    await route.fulfill(replies[Math.min(names.length, replies.length) - 1]);
  });
  await page.route("**/api/ai/clean-dictation", (r) => r.fulfill({ json: { lines: [] } }));
  return names;
}
const DOWN = { status: 502, json: { detail: { code: "service_down", message: "…" } } };
const NOT_SET_UP = { status: 503, json: { detail: { code: "not_set_up", message: "…" } } };
const heard = (text: string) => ({ json: { text } });

const capture = (page: Page) => page.getByRole("dialog", { name: "Quick Capture" });

for (const type of ["audio/webm", "audio/mp4"]) {
  test(`a real ${type} recording is recognized by the server, and a missing key is explained`, async ({ page }) => {
    await page.addInitScript((mimeType) => {
      const Real = window.MediaRecorder;
      if (!Real.isTypeSupported(mimeType)) return void Object.assign(window, { __unsupported: true });
      Object.assign(window, { MediaRecorder: class extends Real { constructor(s: MediaStream, o?: MediaRecorderOptions) { super(s, { ...o, mimeType }); } } });
    }, type);
    await page.goto("/actions");
    test.skip(await page.evaluate(() => "__unsupported" in window), `This browser can't record ${type}`);
    await openCapture(page);
    await capture(page).getByRole("button", { name: "Start voice recording" }).click();
    await expect(capture(page).getByText("Stop · 0:01")).toBeVisible();
    const answered = page.waitForResponse("**/api/ai/transcribe");
    await capture(page).getByRole("button", { name: "Stop recording" }).click();
    // The real API, which has no transcription key here. A file it couldn't recognize would be "unreadable" instead.
    const response = await answered;
    expect((await response.json()).detail.code).toBe("not_set_up");
    await expect(capture(page).getByRole("alert")).toContainText("Voice isn't set up on the server");
    await expect(capture(page).getByRole("alert")).toContainText("Your recording is kept");
  });
}

test("Quick Capture: a failed recording stays, survives closing the app, and Try again writes it down", async ({ page }, info) => {
  await likeIphone(page);
  const typed = uid("Typed first");
  const names = await answers(page, DOWN, DOWN, heard("Call Sam about Friday. Order printer ink."));
  await page.goto("/actions");
  await openCapture(page);
  const draft = capture(page).getByRole("textbox", { name: "Task text" });
  await draft.fill(typed);
  await capture(page).getByRole("button", { name: "Start voice recording" }).click();
  await capture(page).getByRole("button", { name: "Stop recording" }).click();
  await expect(capture(page).getByRole("alert")).toHaveText("The transcription service isn't answering right now. Your recording is kept.");
  await expect(draft).toHaveValue(typed);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-voice-capture-problem.png` });
  await capture(page).getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => names.length).toBe(2);
  await expect(capture(page).getByRole("alert")).toBeVisible();

  // iOS closed the app: the recording is offered again.
  await page.reload();
  await openCapture(page);
  await expect(capture(page).getByText(/^Your recording from .* isn't written down yet\.$/)).toBeVisible();
  await capture(page).getByRole("button", { name: "Try again" }).click();
  await expect(draft).toHaveValue("Call Sam about Friday\nOrder printer ink");
  await expect(capture(page).getByRole("button", { name: "Try again" })).toHaveCount(0);
  expect(names).toEqual(["capture.m4a", "capture.m4a", "capture.m4a"]);

  // Written down, so it isn't offered a second time.
  await page.reload();
  await openCapture(page);
  await page.waitForTimeout(500);
  await expect(capture(page).getByText(/isn't written down yet/)).toHaveCount(0);
});

test("deleting a kept recording takes two taps", async ({ page }) => {
  await likeIphone(page);
  await answers(page, heard(""));
  await page.goto("/actions");
  await openCapture(page);
  await capture(page).getByRole("button", { name: "Start voice recording" }).click();
  await capture(page).getByRole("button", { name: "Stop recording" }).click();
  await expect(capture(page).getByRole("alert")).toContainText("No words were heard in that recording.");
  await capture(page).getByRole("button", { name: "Delete recording" }).click();
  await capture(page).getByRole("button", { name: "Delete for good?" }).click();
  await expect(capture(page).getByRole("alert")).toHaveCount(0);
  await page.reload();
  await openCapture(page);
  await page.waitForTimeout(500);
  await expect(capture(page).getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("Speak to Helm: a stray tap keeps the recording, and reopening offers it before listening again", async ({ page }, info) => {
  await likeIphone(page);
  const names = await answers(page, NOT_SET_UP, heard("Move trash to tomorrow."));
  await page.route("**/api/chat/today*", (r) => r.fulfill({ json: { thread: null, messages: [], proposals: [] } }));
  await page.goto("/helm");
  const speak = () => (info.project.name === "iphone" ? page : page.getByRole("complementary", { name: "Ask Helm" }))
    .getByRole("button", { name: "Speak to Helm" }).click();
  await speak();
  const sheet = page.getByRole("dialog", { name: "Voice capture" });
  await expect(sheet.getByText("Listening…")).toBeVisible();
  await page.mouse.click(10, 10); // beside the sheet
  await expect(sheet.getByText("Listening…")).toBeVisible();
  await sheet.getByRole("button", { name: "Stop recording" }).click();
  await expect(sheet.getByRole("alert")).toContainText("Voice isn't set up on the server");
  await page.screenshot({ path: `test-results/screens/${info.project.name}-voice-sheet-problem.png` });
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toHaveCount(0);

  await speak();
  await expect(sheet.getByText(/isn't written down yet/)).toBeVisible();
  await sheet.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("textbox", { name: "Voice transcript" })).toHaveValue("Move trash to tomorrow.");
  expect(names).toEqual(["capture.m4a", "capture.m4a"]);
});

test("the devotional chat: the reason shows above the message box, and the words land in it", async ({ page, context }, info) => {
  await (await rest(context))(`notes?entry_date=eq.${localToday()}`, {}, "DELETE"); // A fresh conversation.
  await likeIphone(page);
  const names = await answers(page, DOWN, heard("I read Acts 4 this morning."));
  await page.goto("/notebooks?write=devotional");
  const box = page.getByRole("textbox", { name: "Your message" });
  await box.fill("Before that:");
  await page.getByRole("button", { name: "Dictate your message" }).click();
  await page.getByRole("button", { name: "Stop dictating your message" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "transcription service" })).toContainText("Your recording is kept");
  await page.screenshot({ path: `test-results/screens/${info.project.name}-voice-devotional-problem.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(box).toHaveValue("Before that: I read Acts 4 this morning.");
  expect(names).toEqual(["capture.m4a", "capture.m4a"]);
});

test("notes: words typed while a recording is being written down are kept", async ({ page, context }) => {
  await likeIphone(page);
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => { answer = resolve; });
  let name = "";
  await page.route("**/api/ai/transcribe", async (route) => {
    name = /filename="([^"]*)"/.exec(route.request().postDataBuffer()!.toString("latin1"))![1];
    await waiting;
    await route.fulfill(heard("Spoken words."));
  });
  const { call, id } = await openNote(page, context, uid("Sermon"));
  const text = page.getByRole("textbox", { name: "Entry text" });
  await page.getByRole("button", { name: "Dictate into note", exact: true }).click();
  await page.getByRole("button", { name: "Stop dictating into note" }).click();
  await text.click();
  await page.keyboard.type("Typed meanwhile.");
  answer();
  // The cursor is still in the note, as it is on an iPhone: the words must appear, and typing on must not erase them.
  await expect(text).toContainText("Spoken words.");
  await page.keyboard.type(" And more.");
  await expect(text).toContainText("Typed meanwhile.");
  await expect(text).toContainText("Spoken words.");
  await expect.poll(async () => (await call<{ body: string }>(`notes?id=eq.${id}&select=body`))[0].body).toMatch(/Spoken words\..*And more|And more.*Spoken words\./);
  expect(name).toBe("capture.m4a");
});

test("each microphone problem is named", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => {
      throw new DOMException("", (window as unknown as { __mic: string }).__mic);
    } } });
  });
  await page.goto("/actions");
  await openCapture(page);
  for (const [error, words] of [["NotAllowedError", "The microphone is turned off for helm."], ["NotFoundError", "No microphone was found"], ["NotReadableError", "Another app or a call may be using it"]]) {
    await page.evaluate((e) => Object.assign(window, { __mic: e }), error);
    await capture(page).getByRole("button", { name: "Start voice recording" }).click();
    await expect(capture(page).getByRole("alert")).toContainText(words);
  }
});

test("a long recording is sent in parts and comes back whole", async ({ page }) => {
  await page.clock.install();
  await likeIphone(page);
  const names = await answers(page, heard("First part."), heard("Second part."));
  await page.goto("/actions");
  await openCapture(page);
  await capture(page).getByRole("button", { name: "Start voice recording" }).click();
  await expect(capture(page).getByRole("button", { name: "Stop recording" })).toBeVisible();
  await page.clock.runFor(125_000);
  await capture(page).getByRole("button", { name: "Stop recording" }).click();
  await page.clock.runFor(1000);
  await expect(capture(page).getByRole("textbox", { name: "Task text" })).toHaveValue("First part\nSecond part");
  expect(names).toHaveLength(2);
});

test("closing the app while the words are being tidied up keeps the recording", async ({ page }, info) => {
  await likeIphone(page);
  await answers(page, heard("Move trash to tomorrow."));
  await page.route("**/api/ai/clean-dictation", () => {}); // Never answers.
  await page.route("**/api/chat/today*", (r) => r.fulfill({ json: { thread: null, messages: [], proposals: [] } }));
  await page.goto("/helm");
  const speak = () => (info.project.name === "iphone" ? page : page.getByRole("complementary", { name: "Ask Helm" }))
    .getByRole("button", { name: "Speak to Helm" }).click();
  await speak();
  const sheet = page.getByRole("dialog", { name: "Voice capture" });
  await sheet.getByRole("button", { name: "Stop recording" }).click();
  await expect(sheet.getByText("Writing it down…")).toBeVisible();
  await page.waitForTimeout(500);
  await page.reload();
  await speak();
  await expect(sheet.getByText(/isn't written down yet/)).toBeVisible();
});
