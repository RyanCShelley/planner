import { expect, test, type Page } from "@playwright/test";
import { rest, uid } from "./helpers";

// Saved text has to show in the editor the first time, even when it loads after the editor is on screen.
// Before the fix, Life Plan showed only the placeholder until you switched tabs and back.

/** Holds back reads of a table so the editor is on screen before its content arrives (the slow-network case). */
async function slowReads(page: Page, table: string, ms = 1200) {
  await page.route(`**/rest/v1/${table}?**`, async (route) => {
    if (route.request().method() === "GET") await new Promise((r) => setTimeout(r, ms));
    await route.continue();
  });
}

async function saveDoc(call: Awaited<ReturnType<typeof rest>>, slug: string, title: string, body: string) {
  const [existing] = await call(`life_plan_docs?slug=eq.${slug}&select=id`);
  if (existing) await call(`life_plan_docs?id=eq.${existing.id}`, { body }, "PATCH");
  else await call("life_plan_docs", { slug, title, body });
}

test("Life Plan shows saved text on first load, without switching tabs", async ({ page, context }, info) => {
  const call = await rest(context);
  const mission = uid("Glorify God and enjoy Him");
  const money = uid("Debt free by 2028");
  await saveDoc(call, "resolutions", "Mission & Resolutions", `<h2>Chief Aim</h2><p>${mission}</p>`);
  await saveDoc(call, "think_and_grow_rich", "Think & Grow Rich — Financial Focus", `<p>${money}</p>`);

  await slowReads(page, "life_plan_docs");
  await page.goto("/areas?tab=resolutions");
  const editor = page.getByRole("textbox", { name: "Mission and Resolutions" });
  await expect(editor).toBeVisible();
  await expect(editor).toContainText(mission);
  await expect(editor.locator("h2")).toHaveText("Chief Aim");
  await expect(editor.locator(".is-editor-empty")).toHaveCount(0);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-life-plan-loaded.png`, fullPage: true });

  await page.getByRole("button", { name: "Financial Focus (Think & Grow Rich)" }).click();
  await expect(page.getByRole("textbox", { name: "Financial Focus" })).toContainText(money);

  // Editing still works normally after the late load, and what you type is what gets saved.
  await page.getByRole("button", { name: "Mission & Resolutions" }).click();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Daily.");
  await expect(editor).toContainText(`${mission} Daily.`);
  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/life_plan_docs") && r.request().method() === "POST" && r.ok());
  await page.getByRole("button", { name: "Save Changes" }).click();
  await saved;
  const [doc] = await call<{ body: string }>("life_plan_docs?slug=eq.resolutions&select=body");
  expect(doc.body).toContain(`${mission} Daily.`);
});

test("Notes: picking another note shows that note's text, not the last one's", async ({ page, context }, info) => {
  const call = await rest(context);
  const a = uid("Note A");
  const b = uid("Note B");
  await call("notes", { title: a, body: `<p>Body of ${a}</p>`, kind: "note" });
  await call("notes", { title: b, body: `<p>Body of ${b}</p>`, kind: "note" });

  await page.goto("/notebooks");
  await page.getByRole("navigation", { name: "Notebooks" }).getByRole("button", { name: /^Notes/ }).filter({ visible: true }).first().click();
  const body = page.getByRole("textbox", { name: "Entry text" });
  const back = async () => {
    if (info.project.name === "iphone") await page.getByRole("button", { name: "Notes", exact: true }).click();
  };

  await page.getByRole("button", { name: new RegExp(a) }).click();
  await expect(body).toHaveText(`Body of ${a}`);
  await back();
  await page.getByRole("button", { name: new RegExp(b) }).click();
  await expect(body).toHaveText(`Body of ${b}`);
  await back();
  await page.getByRole("button", { name: new RegExp(a) }).click();
  await expect(body).toHaveText(`Body of ${a}`);
});
