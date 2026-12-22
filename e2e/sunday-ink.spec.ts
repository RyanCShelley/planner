import { expect, test, type Page } from "@playwright/test";
import { rest } from "./helpers";

// Sunday notebook (Ryan, 2026-12-18): handwrite church notes with the Pencil, Helm transcribes them beside the ink.
// The strokes here go through the real pointer path (a mouse stands in for the Pencil). Transcription is mocked.

type Row = Record<string, unknown>;

// A tiny single-stroke letter set (4 wide x 6 tall) so the screenshots read like hand-printed notes.
const P = (s: string) => s.split(" ").map((xy) => xy.split(",").map(Number) as [number, number]);
const GLYPHS: Record<string, [number, number][][]> = {
  A: [P("0,6 2,0 4,6"), P("1,3.5 3,3.5")], B: [P("0,6 0,0 3,0 4,1 4,2 3,3 0,3"), P("3,3 4,4 4,5 3,6 0,6")],
  C: [P("4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5")], D: [P("0,0 0,6 3,6 4,5 4,1 3,0 0,0")], E: [P("4,0 0,0 0,6 4,6"), P("0,3 3,3")],
  F: [P("4,0 0,0 0,6"), P("0,3 3,3")], G: [P("4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3 2,3")], H: [P("0,0 0,6"), P("4,0 4,6"), P("0,3 4,3")],
  I: [P("2,0 2,6"), P("1,0 3,0"), P("1,6 3,6")], K: [P("0,0 0,6"), P("4,0 0,3.5"), P("1.5,2.5 4,6")], L: [P("0,0 0,6 4,6")],
  M: [P("0,6 0,0 2,3 4,0 4,6")], N: [P("0,6 0,0 4,6 4,0")], O: [P("1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0")],
  P: [P("0,6 0,0 3,0 4,1 4,2 3,3 0,3")], R: [P("0,6 0,0 3,0 4,1 4,2 3,3 0,3"), P("2,3 4,6")],
  S: [P("4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 1,6 0,5")], T: [P("0,0 4,0"), P("2,0 2,6")], U: [P("0,0 0,5 1,6 3,6 4,5 4,0")],
  V: [P("0,0 2,6 4,0")], W: [P("0,0 1,6 2,3 3,6 4,0")], Y: [P("0,0 2,3 4,0"), P("2,3 2,6")],
  "1": [P("1,1 2,0 2,6"), P("1,6 3,6")], "2": [P("0,1 1,0 3,0 4,1 4,2 0,6 4,6")], ":": [P("2,1.5 2,1.8"), P("2,4.5 2,4.8")],
  "-": [P("1,3 3,3")], ".": [P("1.8,5.7 2,6")], "=": [P("0,2 4,2"), P("0,4 4,4")], ">": [P("0,3 4,3"), P("2.5,1.5 4,3 2.5,4.5")],
  "#": [P("0,1 4,1 4,5 0,5 0,1")],
};

async function write(page: Page, testId: string, lines: string[], firstLine = 2) {
  const box = (await page.getByTestId(testId).boundingBox())!;
  const s = box.width / 1000;
  const size = 3.8;
  let seed = 7;
  const jitter = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.3;
  for (const [row, text] of lines.entries()) {
    const baseY = (firstLine + row) * 50 - 6;
    let x = 100;
    for (const ch of text) {
      for (const stroke of GLYPHS[ch] ?? []) {
        const pts = stroke.map(([gx, gy]) => {
          const px = x + (gx + jitter() + (6 - gy) * 0.12) * size;
          const py = baseY - (6 - gy + jitter()) * size;
          return [box.x + px * s, box.y + py * s] as const;
        });
        await page.mouse.move(pts[0][0], pts[0][1]);
        await page.mouse.down();
        for (const [px, py] of pts.slice(1)) await page.mouse.move(px, py, { steps: 3 });
        await page.mouse.up();
      }
      x += 6 * size;
    }
  }
}

async function shot(page: Page, name: string, size?: { width: number; height: number }) {
  const before = page.viewportSize()!;
  if (size) await page.setViewportSize(size);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `test-results/screens/${name}.png` });
  if (size) await page.setViewportSize(before);
}

const strokeCount = async (call: Awaited<ReturnType<typeof rest>>, noteId: string) => {
  const [ink] = await call<Row>(`note_ink?note_id=eq.${noteId}&select=pages`);
  return ((ink?.pages as { strokes: unknown[] }[] | undefined) ?? []).reduce((n, p) => n + p.strokes.length, 0);
};

test("Sunday notebook: write with the Pencil, ink saves, transcribe beside it", async ({ page, context }, info) => {
  test.setTimeout(120_000);
  const call = await rest(context);
  await page.goto("/notebooks");
  const nav = page.getByRole("navigation", { name: "Notebooks" });
  await nav.getByRole("button", { name: /Sunday/ }).click();
  const [sunday] = await call<Row>("notebooks?key=eq.sunday&select=id,ink,ai_read");
  expect(sunday).toMatchObject({ ink: true, ai_read: true });
  await call(`notes?notebook_id=eq.${sunday.id}`, {}, "DELETE");

  await page.getByRole("button", { name: "Today's page" }).click();
  const dialog = page.getByRole("dialog", { name: "Sunday page" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("ink-page-1")).toBeVisible();
  const [note] = await call<Row>(`notes?notebook_id=eq.${sunday.id}&select=id,title`);
  expect(note.title).toMatch(/^Sunday · /);

  // Black then blue ink, through the pointer path.
  await write(page, "ink-page-1", ["ROMANS 12:1-2 - PASTOR MIKE"], 2);
  await dialog.getByRole("button", { name: "Blue ink" }).click();
  await write(page, "ink-page-1", ["LIVING SACRIFICE = WHOLE LIFE"], 3);
  await dialog.getByRole("button", { name: "Black ink" }).click();
  await write(page, "ink-page-1", ["1. PRESENT YOUR BODIES", "  > MY SCHEDULE SHOWS WHAT I WORSHIP", "2. DONT BE CONFORMED"], 4);
  await dialog.getByRole("button", { name: "Blue ink" }).click();
  await write(page, "ink-page-1", ["# TALK WITH SARAH ABOUT SABBATH"], 8);
  await expect(dialog.getByRole("status")).toHaveText(" · Saved");
  const drawn = await strokeCount(call, note.id as string);
  expect(drawn).toBeGreaterThan(100);

  // Undo and redo one stroke; the eraser removes whole strokes.
  await dialog.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => strokeCount(call, note.id as string)).toBe(drawn - 1);
  await dialog.getByRole("button", { name: "Redo" }).click();
  await expect.poll(() => strokeCount(call, note.id as string)).toBe(drawn);
  await dialog.getByRole("button", { name: "Eraser" }).click();
  const box = (await dialog.getByTestId("ink-page-1").boundingBox())!;
  const s = box.width / 1000;
  await page.mouse.move(box.x + 95 * s, box.y + 70 * s);
  await page.mouse.down();
  await page.mouse.move(box.x + 125 * s, box.y + 95 * s, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => strokeCount(call, note.id as string)).toBeLessThan(drawn);
  await dialog.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => strokeCount(call, note.id as string)).toBe(drawn);
  await dialog.getByRole("button", { name: "Black ink" }).click();

  if (info.project.name === "mac") {
    await shot(page, "ipad-landscape-1-writing", { width: 1180, height: 820 });
    await shot(page, "ipad-portrait-1-writing", { width: 820, height: 1180 });
  } else {
    await shot(page, "iphone-sunday-1-writing");
  }

  // Reopening loads the ink back from the database.
  await page.reload();
  await nav.getByRole("button", { name: /Sunday/ }).click();
  await page.getByRole("button", { name: "Today's page" }).click();
  await expect.poll(() => page.getByTestId("ink-page-1").evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n;
  })).toBeGreaterThan(1000);

  // Transcribe: the page goes up as a PNG; the text and a title come back into the entry.
  let sent = 0;
  await page.route("**/api/ai/transcribe-ink", async (route) => {
    sent = (route.request().postDataBuffer()?.toString("latin1").match(/filename="page-\d+\.png"/g) ?? []).length;
    await route.fulfill({ json: {
      title: "Romans 12:1-2: a living sacrifice",
      html: "<h3>Romans 12:1-2 - Pastor Mike(?)</h3><p>Living sacrifice = whole life</p><ol><li><p>Present your bodies</p><ul><li><p>-&gt; my schedule shows what I worship</p></li></ul></li><li><p>Don't be conformed</p></li></ol><p>☐ Talk with Sarah about Sabbath</p>",
    } });
  });
  await page.route("**/api/ai/commitments", (route) => route.fulfill({ json: { commitments: [{ title: "Talk with Sarah about our Sabbath rhythm", when: "week" }] } }));
  await dialog.getByRole("button", { name: "Transcribe" }).click();
  await expect(dialog.getByText("Present your bodies")).toBeVisible();
  expect(sent).toBe(1);
  await expect(dialog.getByRole("textbox", { name: "Title" })).toHaveValue("Romans 12:1-2: a living sacrifice");
  await expect.poll(async () => (await call<Row>(`notes?id=eq.${note.id}&select=title,body`))[0])
    .toMatchObject({ title: "Romans 12:1-2: a living sacrifice", body: expect.stringContaining("Present your bodies") });
  expect((await call<Row>(`note_ink?note_id=eq.${note.id}&select=transcribed_at`))[0].transcribed_at).toBeTruthy();
  await dialog.getByRole("region", { name: "Commitments" }).getByRole("button", { name: "Find commitments" }).click();
  await expect(dialog.getByText("Helm found 1")).toBeVisible();

  if (info.project.name === "mac") {
    await shot(page, "ipad-landscape-2-transcribed", { width: 1180, height: 820 });
    await shot(page, "ipad-portrait-2-text", { width: 820, height: 1180 });
  } else {
    await shot(page, "iphone-sunday-2-text");
  }

  // Back in the notebook, the entry shows its transcribed title and text.
  await dialog.getByRole("button", { name: "Sunday" }).click();
  await expect(dialog).toBeHidden();
  if (info.project.name === "mac") {
    await expect(page.getByRole("heading", { name: "Romans 12:1-2: a living sacrifice" })).toBeVisible();
    await shot(page, "ipad-landscape-3-notebook", { width: 1180, height: 820 });
  }
});
