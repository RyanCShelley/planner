import { expect, test, type Page } from "@playwright/test";
import { localToday, mondayOf, rest, shiftDays, uid } from "./helpers";

// Plan the week (Weekly Review steps 6-11): Capture, Batch, Teamwork commitments, Time blocks, Client work.
// Helm's grouping and Teamwork are mocked; what he keeps is saved for real and read back.
const service = () => process.env.SUPABASE_SERVICE_ROLE_KEY!;
const sb = (path: string, init: RequestInit = {}) =>
  fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: service(), Authorization: `Bearer ${service()}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates", ...(init.headers ?? {}) },
  });
const step = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^\\d+\\s*${name}$`) }).click();

test("plan the week: capture, batch, Teamwork, plan the days and Send to Teamwork", async ({ page, context }, info) => {
  const shot = async (name: string) => {
    const size = page.viewportSize()!;
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: size.width, height: Math.min(Math.max(size.height, height), 2400) });
    await page.screenshot({ path: `test-results/screens/${info.project.name}-plan-${name}.png` });
    await page.setViewportSize(size);
  };
  const call = await rest(context);
  const [{ user_id }] = await call<{ user_id: string }>("areas?select=user_id&limit=1");
  const mon = shiftDays(mondayOf(localToday()), 7);
  // Earlier specs leave ungrouped items; park them so this spec's are easy to find.
  await call("items?done_at=is.null&due_date=is.null", { someday: true }, "PATCH");
  await call(`blocks?date=gte.${mon}&date=lte.${shiftDays(mon, 6)}`, {}, "DELETE");
  expect((await sb("work_brief_settings?on_conflict=user_id", { method: "POST", body: JSON.stringify({
    user_id, site: "smamarketing.teamwork.com", api_key: "k", teamwork_user_id: 157449, teamwork_name: "Ryan Shelley", enabled: true,
  }) })).ok).toBe(true);

  const tw = [
    { id: 901, name: "Q1 content calendar", due: shiftDays(mon, 0), overdue: false, project_id: "1", project: "Caliber Collision", tasklist: "SEO", est_min: 180, url: "https://smamarketing.teamwork.com/app/tasks/901" },
    { id: 902, name: "Ridgeway sitemap", due: shiftDays(mon, -10), overdue: true, project_id: "2", project: "Ridgeway Dental", tasklist: "Site", est_min: null, url: "https://smamarketing.teamwork.com/app/tasks/902" },
  ];
  await page.route("**/api/teamwork/week**", (r) => r.fulfill({ json: { site: "smamarketing.teamwork.com", tasks: tw } }));
  await page.route("**/api/teamwork/projects", (r) => r.fulfill({ json: { projects: [{ id: "1", name: "Caliber Collision" }, { id: "2", name: "Ridgeway Dental" }] } }));
  await page.route("**/api/teamwork/projects/1/tasklists", (r) => r.fulfill({ json: { tasklists: [{ id: "77", name: "Account management" }] } }));
  let sent: unknown = null;
  await page.route("**/api/teamwork/send", (r) => { sent = r.request().postDataJSON(); return r.fulfill({ json: { task_id: "555", url: "https://smamarketing.teamwork.com/app/tasks/555", removed: true } }); });

  try {
    // 6. Capture: a dump, one per line.
    await page.goto("/review?step=6");
    const [mark, mom, reg] = [uid("Reply to Mark re Caliber SOW"), uid("Call Mom about Christmas"), uid("Renew car registration")];
    await page.getByRole("textbox", { name: "Brain dump, one per line" }).fill([mark, mom, reg].join("\n"));
    await page.getByRole("button", { name: "Add 3" }).click();
    const loose = page.getByRole("region", { name: "Not grouped yet" });
    await expect(page.getByRole("textbox", { name: "Brain dump, one per line" })).toHaveValue("");
    await expect(page.getByRole("list", { name: "Not scheduled yet" }).getByText(reg, { exact: true })).toBeVisible();
    await shot("1-capture");

    // 7. Batch: the same batches as the Tasks page. Helm suggests one per task; he applies them, then moves one himself.
    const items = await call<{ id: string; title: string }>(`items?title=in.(${[mark, mom, reg].map((t) => `"${t}"`).join(",")})&select=id,title`);
    const id = (t: string) => items.find((i) => i.title === t)!.id;
    await page.route("**/api/ai/batch-assign", async (r) => {
      const batches = await call<{ id: string; name: string }>("task_batches?select=id,name");
      const home = batches.find((b) => b.name === "Home & Errands")!.id;
      const family = batches.find((b) => b.name === "Family")!.id;
      return r.fulfill({ json: { suggestions: [
        { taskId: id(mark), suggestedBatchId: home, reason: "An email" }, { taskId: id(mom), suggestedBatchId: family, reason: "Family" },
        { taskId: id(reg), suggestedBatchId: home, reason: "An errand" },
      ] } });
    });
    await step(page, "Batch");
    await page.getByRole("button", { name: `${mark}: Personal` }).click(); // mark the work email as Work
    await page.getByRole("button", { name: "Help me batch" }).click();
    const drawer = page.getByRole("dialog", { name: "Help me batch" });
    await drawer.getByRole("button", { name: /^Apply all/ }).click();
    await expect(drawer).toHaveCount(0);
    const family = page.getByRole("region", { name: "Family" });
    await expect(family.getByText(mom)).toBeVisible();
    await expect(page.getByRole("region", { name: "Home & Errands" }).getByRole("button", { name: `${mark}: Work` })).toBeVisible();
    await expect(loose.getByText(reg)).toHaveCount(0);
    // A new batch, and an item moved into it (the batch picker; drag on a Mac does the same).
    await page.getByRole("textbox", { name: "Add a batch" }).fill("$");
    await page.getByRole("textbox", { name: "Add a batch" }).press("Enter");
    await expect(page.getByRole("region", { name: "$" })).toBeVisible();
    if (info.project.name === "mac") {
      await page.getByText(reg, { exact: true }).dragTo(page.getByRole("region", { name: "$" }));
    } else {
      await page.getByRole("combobox", { name: `Batch for ${reg}` }).selectOption({ label: "$" });
    }
    await expect(page.getByRole("region", { name: "$" }).getByText(reg)).toBeVisible();
    await shot("2-batch");
    const [dollar] = await call<{ id: string }>("task_batches?name=eq.%24&select=id");
    await expect.poll(async () => (await call<{ batch_id: string; work: boolean }>(`items?id=eq.${id(reg)}&select=batch_id,work`))[0]).toEqual({ batch_id: dollar.id, work: false });
    expect((await call<{ work: boolean }>(`items?id=eq.${id(mark)}&select=work`))[0].work).toBe(true);
    // The Tasks page shows the same grouping.
    await page.goto("/actions?show=all");
    await expect(page.getByText(mom).first()).toBeVisible();
    await page.goto("/review?step=7");

    // 8. Teamwork commitments, read only.
    await step(page, "Teamwork");
    await expect(page.getByRole("region", { name: "Caliber Collision" }).getByText("Q1 content calendar")).toBeVisible();
    await expect(page.getByRole("region", { name: "Ridgeway Dental" }).getByText("Overdue")).toBeVisible();
    await expect(page.getByText("4h", { exact: true }).first()).toBeVisible(); // 3h + 1h for the one with no estimate
    await shot("3-teamwork");

    // 9. Plan the days: Monday to Sunday, no times. Teamwork tasks sit on their due day; a task goes on a day.
    await step(page, "Plan the days");
    const weekday = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" });
    const monday = page.getByRole("region", { name: `${weekday(mon)} ${Number(mon.slice(8))}` });
    await expect(monday.getByRole("list", { name: "Teamwork on Mon" }).getByText("Q1 content calendar")).toBeVisible();
    const pile = page.getByRole("region", { name: "Not scheduled" });
    if (info.project.name === "mac") {
      await pile.getByRole("button", { name: mom }).dragTo(monday);
      await expect(monday.getByRole("button", { name: mom })).toBeVisible();
      await expect.poll(async () => (await call<{ due_date: string }>(`items?id=eq.${id(mom)}&select=due_date`))[0].due_date).toBe(mon);
    }
    await shot("4-plan-days");

    // The work email goes to Teamwork from its card.
    await pile.getByRole("button", { name: mark }).click();
    const card = page.getByRole("dialog", { name: "Task", exact: true });
    await card.getByRole("button", { name: "More actions" }).click();
    await card.getByRole("button", { name: "Send to Teamwork" }).click();
    const form = card.getByRole("region", { name: "Send to Teamwork" });
    await form.getByRole("combobox").first().selectOption("1");
    await expect(form.getByRole("combobox").nth(1)).toHaveValue("77"); // the only list is picked
    await shot("5-send");
    await form.getByRole("button", { name: "Move to Teamwork" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Moved to Teamwork" })).toBeVisible();
    expect(sent).toMatchObject({ item_id: id(mark), tasklist_id: "77", due_date: null });
  } finally {
    await call("task_batches?name=eq.%24", {}, "DELETE");
    await sb(`work_brief_settings?user_id=eq.${user_id}`, { method: "DELETE" });
    await call(`blocks?date=gte.${mon}&date=lte.${shiftDays(mon, 6)}`, {}, "DELETE");
  }
});
