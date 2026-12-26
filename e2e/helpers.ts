import { expect, type BrowserContext, type Page } from "@playwright/test";

export const uid = (p: string) => `${p} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Calls Supabase REST as the signed-in test user, to set up data (standalone goals have no create button). */
export async function rest(context: BrowserContext) {
  const cookies = (await context.cookies()).filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name));
  const raw = cookies.map((c) => c.value).join("");
  const session = JSON.parse(raw.startsWith("base64-") ? Buffer.from(raw.slice(7), "base64url").toString() : decodeURIComponent(raw));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const headers = {
    apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    Authorization: `Bearer ${session.access_token}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };
  return async function call<T = Record<string, string>>(path: string, body?: unknown, method?: "PATCH" | "DELETE"): Promise<T[]> {
    // DELETE returns nothing, so it needs no read access to the rows it removes.
    const h = method === "DELETE" ? { ...headers, Prefer: "return=minimal" } : headers;
    const res = await fetch(`${url}/rest/v1/${path}`, { method: method ?? (body ? "POST" : "GET"), headers: h, body: body && method !== "DELETE" ? JSON.stringify(body) : undefined });
    if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
    const text = await res.text();
    return text ? JSON.parse(text) : [];
  };
}

export async function makeGoal(context: BrowserContext, goal: string, fields: Record<string, unknown> = {}, area = "Faith") {
  const call = await rest(context);
  const [row] = await call<{ id: string }>(`areas?name=eq.${encodeURIComponent(area)}&select=id`);
  const [created] = await call<{ id: string; area_id: string }>("goals", { area_id: row.id, goal, ...fields });
  return { call, goal: created };
}

/** Ryan's local date (the app's time zone), as YYYY-MM-DD. */
export const localToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

export function shiftDays(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function mondayOf(iso: string) {
  const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return shiftDays(iso, dow === 0 ? -6 : 1 - dow);
}

export async function makeProject(context: BrowserContext, title: string, fields: Record<string, unknown> = {}, area = "Faith") {
  const call = await rest(context);
  const [row] = await call<{ id: string }>(`areas?name=eq.${encodeURIComponent(area)}&select=id`);
  const [created] = await call<{ id: string; area_id: string }>("projects", { area_id: row.id, title, ...fields });
  // Every project gets its goal when it is made.
  const [goal] = await call<{ id: string; area_id: string }>(`goals?project_id=eq.${created.id}&select=id,area_id`);
  return { call, project: created, goal };
}

/** Quick Capture: the header's button on a Mac; on iPhone the plus in the Ask Helm bar, then Add a task. */
export async function openCapture(page: Page) {
  if (page.viewportSize()!.width >= 768) return page.getByRole("button", { name: "Quick Capture", exact: true }).click();
  await page.getByRole("button", { name: "Add a task or photo" }).click();
  await page.getByRole("menuitem", { name: "Add a task" }).click();
}

/** On a project page, open the Ideas & batches or Timeline tab. */
export async function projectStep(page: Page, step: "Result" | "Ideas" | "Sharpen" | "Group & order" | "Schedule" | "Timeline") {
  const tabs = page.getByRole("tablist", { name: "Project views" });
  await expect(tabs).toBeVisible();
  const target = step === "Schedule" || step === "Timeline" ? "Timeline" : "Ideas & batches";
  await tabs.getByRole("tab", { name: target, exact: true }).click();
}

/** Tasks page: "Add a task" opens a small dialog; Enter saves (When follows the view, e.g. Today). */
export async function addTaskOnTasksPage(page: Page, title: string) {
  await page.getByRole("button", { name: "Add a task", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add task" });
  await dialog.getByLabel("Task title").fill(title);
  await dialog.getByLabel("Task title").press("Enter");
  await expect(dialog).toHaveCount(0);
}

/** Tasks page: switch to a smart filter tile, list, Week board, or Completed (navigates back to Lists on iPhone first if needed). */
export async function tasksOption(page: Page, name: string | RegExp) {
  const listsBack = page.getByRole("button", { name: "Lists", exact: true });
  const target = typeof name === "string"
    ? page.getByRole("button", { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s+\\d+)?$`) })
    : page.getByRole("button", { name });
  if (!(await target.first().isVisible()) && (await listsBack.isVisible())) {
    await listsBack.click();
  }
  await target.first().click();
}

/** Makes a note in the Notes notebook and opens it. */
export async function openNote(page: Page, context: BrowserContext, title: string) {
  const call = await rest(context);
  await page.goto("/notebooks"); // The first visit makes the notebooks.
  await expect(page.getByRole("button", { name: /^New notebook/ }).or(page.getByRole("button", { name: /^Notes/ })).first()).toBeVisible();
  const [book] = await call<{ id: string }>("notebooks?name=eq.Notes&select=id");
  const [note] = await call<{ id: string }>("notes", { notebook_id: book?.id ?? null, title, body: "" });
  await page.reload();
  await page.getByRole("button", { name: /Notes \d+$/ }).first().click();
  await page.getByRole("button", { name: new RegExp(title) }).first().click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(title);
  return { call, id: note.id };
}
