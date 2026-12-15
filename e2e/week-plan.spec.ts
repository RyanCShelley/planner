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

test("plan the week: capture, batch, Teamwork, time blocks, client work and Send to Teamwork", async ({ page, context }, info) => {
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
    await page.getByRole("button", { name: "Add 3 to Inbox" }).click();
    const loose = page.getByRole("region", { name: "Not grouped yet" });
    await expect(page.getByRole("textbox", { name: "Brain dump, one per line" })).toHaveValue("");
    await expect(page.getByRole("list", { name: "Already in your Inbox" }).getByText(reg, { exact: true })).toBeVisible();
    await shot("1-capture");

    // 7. Batch: Helm proposes headings and Work/Personal; he moves one himself.
    const items = await call<{ id: string; title: string }>(`items?title=in.(${[mark, mom, reg].map((t) => `"${t}"`).join(",")})&select=id,title`);
    const id = (t: string) => items.find((i) => i.title === t)!.id;
    await page.route("**/api/ai/batch", (r) => r.fulfill({ json: { items: [
      { id: id(mark), heading: "Comms", work: true }, { id: id(mom), heading: "Comms", work: false }, { id: id(reg), heading: "Admin", work: false },
    ] } }));
    await step(page, "Batch");
    await page.getByRole("button", { name: "Group with Helm" }).click();
    const comms = page.getByRole("region", { name: "Comms" });
    await expect(comms.getByText(mark)).toBeVisible();
    await expect(comms.getByRole("button", { name: `${mark}: Work` })).toBeVisible();
    await expect(loose.getByText(reg)).toHaveCount(0);
    // A new heading, and an item moved into it (the heading picker; drag on a Mac does the same).
    await page.getByRole("textbox", { name: "Add a heading" }).fill("$");
    await page.getByRole("textbox", { name: "Add a heading" }).press("Enter");
    await expect(page.getByRole("region", { name: "$" })).toBeVisible();
    if (info.project.name === "mac") {
      await page.getByText(reg, { exact: true }).dragTo(page.getByRole("region", { name: "$" }));
    } else {
      await page.getByRole("combobox", { name: `Heading for ${reg}` }).selectOption("$");
    }
    await expect(page.getByRole("region", { name: "$" }).getByText(reg)).toBeVisible();
    await shot("2-batch");
    await expect.poll(async () => (await call<{ chunk: string; work: boolean }>(`items?id=eq.${id(reg)}&select=chunk,work`))[0]).toEqual({ chunk: "$", work: false });
    expect((await call<{ work: boolean }>(`items?id=eq.${id(mark)}&select=work`))[0].work).toBe(true);

    // 8. Teamwork commitments, read only.
    await step(page, "Teamwork");
    await expect(page.getByRole("region", { name: "Caliber Collision" }).getByText("Q1 content calendar")).toBeVisible();
    await expect(page.getByRole("region", { name: "Ridgeway Dental" }).getByText("Overdue")).toBeVisible();
    await expect(page.getByText("4h", { exact: true }).first()).toBeVisible(); // 3h + 1h for the one with no estimate
    await shot("3-teamwork");

    // 9. Time blocks: a block on Monday 9-12, marked Work.
    await call("blocks", { date: mon, name: "Client work", start_time: "09:00:00", length_min: 180, part_of_day: "morning" });
    await step(page, "Time blocks");
    const blocks = page.getByRole("region", { name: "This week's blocks" });
    await blocks.getByRole("group", { name: "Client work is" }).getByRole("button", { name: "Work" }).click();
    await expect(page.getByRole("region", { name: "Accounted for" })).toContainText("Work blocks3h");
    await shot("4-time-blocks");

    // 10. Client work: the Teamwork task goes in the work block; the work email goes to Teamwork.
    await step(page, "Client work");
    await page.getByRole("combobox", { name: "Block for Q1 content calendar" }).selectOption({ label: `Client work · Mon 09:00` });
    await expect(page.getByRole("region", { name: "Work blocks" })).toContainText("Caliber Collision · Q1 content calendar");
    await expect.poll(async () => (await call(`planned_teamwork?teamwork_task_id=eq.901&select=id`)).length).toBe(1);
    const work = page.getByRole("region", { name: "Work still in Helm" });
    await work.getByRole("listitem").filter({ hasText: mark }).getByRole("button", { name: "Send to Teamwork" }).click();
    const form = work.getByRole("region", { name: "Send to Teamwork" });
    await form.getByRole("combobox").first().selectOption("1");
    await expect(form.getByRole("combobox").nth(1)).toHaveValue("77"); // the only list is picked
    await shot("5-client-work");
    await form.getByRole("button", { name: "Send and remove from Helm" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Sent to Teamwork" })).toBeVisible();
    expect(sent).toEqual({ item_id: id(mark), tasklist_id: "77", due_date: null });
  } finally {
    await sb(`work_brief_settings?user_id=eq.${user_id}`, { method: "DELETE" });
    await call(`blocks?date=gte.${mon}&date=lte.${shiftDays(mon, 6)}`, {}, "DELETE");
  }
});
