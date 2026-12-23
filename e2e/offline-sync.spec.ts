import { expect, test } from "@playwright/test";
import { localToday, rest, uid } from "./helpers";

// Offline-first local cache + write queue + auto-sync:
// Load Today online to populate cache, go offline, add a task offline, come back online, verify auto-sync to DB.

test("offline cache serves Today and queues new tasks to auto-sync when back online", async ({ page, context }, info) => {
  const call = await rest(context);
  const t = localToday();
  const cachedTitle = uid("Cached online task");
  const offlineTitle = uid("Added while offline");
  await call("items", { title: cachedTitle, due_date: t });

  try {
    // 1. Load Today while online so local cache hydrates.
    await page.goto("/helm");
    const personal = page.getByRole("region", { name: "Personal" });
    await expect(personal.getByText(cachedTitle, { exact: true })).toBeVisible();

    // 2. Go offline: cached task stays visible, Offline banner appears, and adding a task works optimistically.
    await context.setOffline(true);
    await expect(page.getByRole("status").filter({ hasText: /Offline · showing cached data/ })).toBeVisible();
    await expect(personal.getByText(cachedTitle, { exact: true })).toBeVisible();

    await personal.getByRole("button", { name: "Add a task" }).click();
    await personal.getByRole("textbox", { name: "New task for today" }).fill(offlineTitle);
    await personal.getByRole("textbox", { name: "New task for today" }).press("Enter");
    await expect(personal.getByText(offlineTitle, { exact: true })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: /1 change waiting to sync/ })).toBeVisible();
    await page.screenshot({ path: `test-results/screens/${info.project.name}-offline-queued.png` });

    // 3. Come back online: queued task automatically syncs to Supabase.
    await context.setOffline(false);
    await expect
      .poll(async () => (await call<{ id: string }>(`items?title=eq.${encodeURIComponent(offlineTitle)}&select=id`)).length, {
        timeout: 15000,
      })
      .toBe(1);
  } finally {
    await context.setOffline(false);
    await call(`items?title=in.("${cachedTitle}","${offlineTitle}")`, {}, "DELETE").catch(() => {});
  }
});
