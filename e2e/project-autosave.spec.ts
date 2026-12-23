import { expect, test, type Page } from "@playwright/test";
import { rest, uid } from "./helpers";

async function newProject(page: Page, title: string) {
  await page.goto("/projects");
  await page.getByRole("button", { name: /^New project in/ }).first().click();
  await page.waitForURL("**/projects/*");
  const titleInput = page.getByLabel("Project title");
  await titleInput.fill(title);
  await titleInput.blur();
  await expect(page.getByRole("heading", { name: "Project goal" })).toBeVisible();
  return page.url();
}

// Purpose left the project page on 2026-12-15 (Ryan): the deck's why will come from Values + Life Plan.
test("the project page has no Purpose box or Save button", async ({ page }) => {
  await newProject(page, uid("No purpose box"));
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Purpose" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Purpose" })).toHaveCount(0);
});

test("leaving the page right after typing keeps the title", async ({ page, context }) => {
  const url = await newProject(page, uid("Leave fast"));
  const id = new URL(url).pathname.split("/").pop()!;
  const title = uid("Renamed then left");
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("link", { name: /All Projects/ }).click(); // before the typing pause would save
  await page.waitForURL("**/projects");

  const call = await rest(context);
  await expect.poll(async () => (await call<{ title: string }>(`projects?id=eq.${id}&select=title`))[0]).toMatchObject({ title });
});

// Reads still on their way when a test ends are not a failure.
test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

/**
 * The race behind "my typing disappeared": a save's reload arrives while you are already typing something newer.
 * Holds every read of `table` that starts after the next write, until the returned function lets them through.
 */
async function holdReloads(page: Page, table: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => { release = resolve; });
  let wrote = false;
  let held = () => {};
  const waiting = new Promise<void>((resolve) => { held = resolve; });
  await page.route(`**/rest/v1/${table}?**`, async (route) => {
    const method = route.request().method();
    if (method === "PATCH") {
      const response = await route.fetch();
      wrote = true;
      return route.fulfill({ response });
    }
    if (method === "GET" && wrote) {
      const response = await route.fetch(); // what is stored now, before the newer text
      held();
      await released;
      return route.fulfill({ response });
    }
    return route.fallback();
  });
  return { waiting, release: async () => {
    const landed = page.waitForResponse((r) => r.url().includes(`/rest/v1/${table}?`) && r.request().method() === "GET");
    release();
    await (await landed).finished();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  } };
}

test("a save finishing while you type keeps the newer project title and goal", async ({ page, context }) => {
  const url = await newProject(page, uid("Slow reload"));
  const id = new URL(url).pathname.split("/").pop()!;
  const call = await rest(context);

  for (const [label, table, column, filter] of [
    ["Project title", "projects", "title", `id=eq.${id}`],
    ["Project goal", "goals", "goal", `project_id=eq.${id}`],
  ]) {
    const field = page.getByRole("textbox", { name: label, exact: true });
    const [first, newer] = [uid("First"), uid("Newer")];
    const reload = await holdReloads(page, table);
    await field.fill(first);
    await field.blur();
    await reload.waiting;
    await field.fill(newer);
    await reload.release();
    await expect(field).toHaveValue(newer);
    await field.blur();
    await expect.poll(async () => (await call(`${table}?${filter}&select=${column}`))[0][column]).toBe(newer);
    await expect(field).toHaveValue(newer);
  }
});

test("a save finishing while you type keeps the newer area name", async ({ page, context }) => {
  const call = await rest(context);
  const [area] = await call<{ id: string }>("areas", { name: uid("Area"), sort: 99 });
  try {
    await page.goto(`/areas/${area.id}`);
    const field = page.getByLabel("Area name");
    const newer = uid("Newer area");
    const reload = await holdReloads(page, "areas");
    await field.fill(uid("First area"));
    await field.blur();
    await reload.waiting;
    await field.fill(newer);
    await reload.release();
    await expect(field).toHaveValue(newer);
    await field.blur();
    await expect.poll(async () => (await call(`areas?id=eq.${area.id}&select=name`))[0].name).toBe(newer);
  } finally {
    await call(`areas?id=eq.${area.id}`, undefined, "DELETE");
  }
});
