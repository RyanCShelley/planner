import { expect, test, type Page } from "@playwright/test";
import { rest, shiftDays, uid } from "./helpers";

// The new home (Ryan's design, 2026-12-22): Teamwork items wait on Today until he moves or removes them, weekdays
// only; the calendar is view only; the menu and the Ask Helm bar replace the tab bar on iPhone.

const service = () => process.env.SUPABASE_SERVICE_ROLE_KEY!;
const sb = (path: string, init: RequestInit = {}) =>
  fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path}`, {
    ...init, headers: { apikey: service(), Authorization: `Bearer ${service()}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
  });

/** The most recent past day with this weekday (0 = Sunday), so the test reads the same any day it runs. */
function last(dow: number) {
  const now = new Date();
  let iso = shiftDays(now.toISOString().slice(0, 10), -1);
  while (new Date(`${iso}T12:00:00Z`).getUTCDay() !== dow) iso = shiftDays(iso, -1);
  return iso;
}
const at = (page: Page, day: string) => page.clock.setFixedTime(new Date(`${day}T15:00:00Z`));
const shot = (page: Page, project: string, name: string) => page.screenshot({ path: `test-results/screens/${project}-new-today-${name}.png` });

test("Today: Teamwork waits to be moved, Remove keeps it, weekends hide it", async ({ page, context }, info) => {
  const call = await rest(context);
  const [{ user_id }] = await call<{ user_id: string }>("areas?select=user_id&limit=1");
  await call("items?done_at=is.null", { someday: true }, "PATCH");
  const tue = last(2);
  const sat = last(6);
  const [sow, report, bill, sink] = ["Send the SOW", "Review the report", "Pay the bill", "Fix the sink"].map(uid);
  for (const [title, fields] of [[sow, { work: true }], [report, { work: true, due_date: shiftDays(tue, 9) }], [bill, { due_date: shiftDays(tue, -30) }], [sink, { due_date: tue }]] as const)
    await call("items", { title, ...fields });
  const id = async (title: string) => (await call<{ id: string }>(`items?title=eq.${encodeURIComponent(title)}&select=id`))[0]?.id;

  let sent: unknown = null;
  await page.route("**/api/calendar/events**", (r) => r.fulfill({ json: { connected: true, events: [
    { id: "b", title: "Client call", start: `${tue}T14:00:00Z`, end: `${tue}T14:30:00Z`, all_day: false },
    { id: "a", title: "Office closed", start: tue, end: tue, all_day: true },
  ] } }));
  await page.route("**/api/teamwork/projects", (r) => r.fulfill({ json: { projects: [{ id: "1", name: "Caliber" }] } }));
  await page.route("**/api/teamwork/projects/1/tasklists", (r) => r.fulfill({ json: { tasklists: [{ id: "77", name: "SEO" }] } }));
  await page.route("**/api/teamwork/send", async (r) => {
    sent = r.request().postDataJSON();
    await call(`items?title=eq.${encodeURIComponent(sow)}`, {}, "DELETE"); // as the server does
    await r.fulfill({ json: { task_id: "9", url: "https://smamarketing.teamwork.com/app/tasks/9", removed: true } });
  });

  try {
    expect((await sb("work_brief_settings?on_conflict=user_id", { method: "POST", body: JSON.stringify({
      user_id, site: "smamarketing.teamwork.com", api_key: "k", teamwork_user_id: 1, teamwork_name: "Test", enabled: true }) })).ok).toBe(true);
    await at(page, tue);
    await page.goto("/helm");
    const teamwork = page.getByRole("region", { name: "Teamwork", exact: true });
    const personal = page.getByRole("region", { name: "Personal" });
    const calendar = page.getByRole("region", { name: "Calendar" });
    // Everything waiting to move is here, whatever its date; today's tasks show in Personal while late ones tuck behind Late (N).
    await expect(teamwork.getByText(sow)).toBeVisible();
    await expect(teamwork.getByText(report)).toBeVisible();
    await expect(personal.getByText(sink)).toBeVisible();
    await expect(personal.getByText(bill)).toHaveCount(0);
    await personal.getByRole("button", { name: "Late (1)" }).click();
    await expect(personal.getByText(bill)).toBeVisible();
    // Meetings and timed events only: nothing that lasts all day, and nothing to tick.
    await expect(calendar.getByRole("listitem")).toHaveText([/\d+:\d\d [AP]M\s*Client call/]);
    await expect(calendar.getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByText("4 tasks · 1 event").first()).toBeVisible();
    await shot(page, info.project.name, "1-weekday");
    // He can hide the calendar, and it stays hidden.
    await calendar.getByRole("button", { name: "Hide the calendar" }).click();
    await expect(calendar.getByRole("listitem")).toHaveCount(0);
    await page.reload();
    await calendar.getByRole("button", { name: "Show the calendar" }).click();
    await expect(calendar.getByText("Client call")).toBeVisible();

    // Move: pick the project, its only list is chosen, and it leaves Today.
    const sowId = await id(sow);
    await teamwork.getByRole("button", { name: `Move ${sow} to Teamwork` }).click();
    const sheet = page.getByRole("dialog", { name: "Move to Teamwork" });
    await sheet.getByRole("combobox").first().selectOption("1");
    await expect(sheet.getByRole("combobox").nth(1)).toHaveValue("77");
    await sheet.getByRole("button", { name: "Move to Teamwork" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(teamwork.getByText(sow)).toHaveCount(0);
    expect(sent).toEqual({ item_id: sowId, tasklist_id: "77", due_date: null, project: "Caliber", tasklist: "SEO" });

    // Remove: it stays in Helm as his own task, and Undo puts it back.
    await teamwork.getByRole("button", { name: `Remove ${report} from Teamwork` }).click();
    await expect(teamwork).toHaveCount(0);
    const work = async () => (await call<{ work: boolean }>(`items?title=eq.${encodeURIComponent(report)}&select=work`))[0].work;
    expect(await work()).toBe(false);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(teamwork.getByText(report)).toBeVisible();

    // A circle means done; Add a task lands on today.
    await personal.getByRole("checkbox", { name: `Complete ${sink}` }).click();
    await expect(personal.getByText(sink)).toHaveCount(0);
    await personal.getByRole("button", { name: "Add a task" }).click();
    const added = uid("Call the bank");
    await personal.getByRole("textbox", { name: "New task for today" }).fill(added);
    await personal.getByRole("textbox", { name: "New task for today" }).press("Enter");
    await expect(personal.getByText(added)).toBeVisible();

    // Saturday: no Teamwork; overdue task still reachable behind Late (1).
    await at(page, sat);
    await page.reload();
    await expect(personal.getByText(bill)).toHaveCount(0);
    await personal.getByRole("button", { name: "Late (1)" }).click();
    await expect(personal.getByText(bill)).toBeVisible();
    await expect(teamwork).toHaveCount(0);
  } finally {
    await sb(`work_brief_settings?user_id=eq.${user_id}`, { method: "DELETE" });
    await call("items?done_at=is.null", { someday: true }, "PATCH");
  }
});

test("a work capture goes to the Teamwork group, and one tap makes it his own", async ({ page, context }) => {
  const call = await rest(context);
  await page.route("**/api/ai/suggest-areas", (r) => r.fulfill({
    json: { suggestions: (r.request().postDataJSON() as { ids: string[] }).ids.map((id) => ({ id, work: true })) } }));
  await at(page, last(3));
  await page.goto("/helm");
  const title = uid("Send the client invoice");
  await page.getByRole("button", { name: "Add a task", exact: true }).click();
  await page.getByRole("textbox", { name: "New task for today" }).fill(title);
  await page.getByRole("textbox", { name: "New task for today" }).press("Enter");
  await expect(page.getByRole("region", { name: "Teamwork", exact: true }).getByText(title)).toBeVisible();
  await page.getByRole("status").filter({ hasText: "Helm put it with your Teamwork tasks" }).getByRole("button", { name: "Change" }).click();
  await page.getByRole("button", { name: "Not work" }).click();
  await expect(page.getByRole("region", { name: "Personal" }).getByText(title)).toBeVisible();
  await call(`items?title=eq.${encodeURIComponent(title)}`, {}, "DELETE");
});

test("the menu reaches every page, and Ask Helm answers, shows Undo and Approvals", async ({ page }, info) => {
  const mobile = info.project.name === "iphone";
  const thread = { id: "t-e2e", kind: "daily", day: "2026-12-22", title: "Today", project_id: null, created_at: "2026-12-22T09:00:00Z", updated_at: "2026-12-22T09:00:00Z" };
  let savedMessages: unknown[] = [];
  let savedProposals: unknown[] = [];
  await page.route("**/api/chat/today*", (r) => r.fulfill({ json: { thread, messages: savedMessages, proposals: savedProposals } }));
  await page.route("**/api/chat/message", (r) => {
    const body = r.request().postDataJSON() as { text: string; mode?: string };
    const user_message = { id: `u-${Date.now()}`, thread_id: thread.id, role: "user", content: body.text, actions: [] };
    const assistant_message = {
      id: `a-${Date.now()}`, thread_id: thread.id, role: "assistant",
      content: `You asked: ${body.text}`,
      actions: [{ kind: "created", item_id: "i-fake", title: "Take out the trash", subtitle: "Personal · Today", undone: false }],
    };
    const proposal = {
      id: "p-e2e", thread_id: thread.id, message_id: assistant_message.id, kind: "replan_day",
      title: "Apply the new plan?", summary: "Project update → 11:00 AM. Calendar events stay unchanged.",
      operations: [], status: "pending", resolved_at: null, created_at: "2026-12-22T09:01:00Z",
    };
    savedMessages = [...savedMessages, user_message, assistant_message];
    savedProposals = [proposal];
    return r.fulfill({ json: { thread, user_message, assistant_message, proposal, mutated: true } });
  });
  await page.route("**/api/chat/undo", (r) => {
    const last = savedMessages[savedMessages.length - 1] as { id: string; content: string; actions: Record<string, unknown>[] };
    const updated = { ...last, actions: [{ ...last.actions[0], undone: true }] };
    savedMessages = [...savedMessages.slice(0, -1), updated];
    return r.fulfill({ json: { message: updated, already_undone: false } });
  });
  await page.route("**/api/chat/proposals/*/cancel", (r) => {
    const updated = { ...(savedProposals[0] as Record<string, unknown>), status: "cancelled" };
    savedProposals = [updated];
    return r.fulfill({ json: { proposal: updated } });
  });

  await page.goto("/helm");
  for (const [name, path] of [["Tasks", "/actions"], ["Life plan", "/areas"], ["Weekly review", "/review"], ["Settings", "/settings"], ["Today", "/helm"]] as const) {
    const menu = page.getByRole("dialog", { name: "Menu" });
    if (mobile) await page.getByRole("button", { name: "Menu", exact: true }).click();
    await (mobile ? menu : page.locator("aside").first()).getByRole("link", { name: new RegExp(`^${name}`) }).click();
    await expect(page).toHaveURL(new RegExp(`${path}(\\?|$)`));
    if (mobile) await expect(menu).toHaveCount(0);
  }
  // iPhone: the bar opens the chat. Mac: the chat is already beside the plan.
  await page.getByRole("textbox", { name: "Ask Helm" }).last().fill("What is late?");
  await page.getByRole("button", { name: "Send", exact: true }).last().click();
  const chat = mobile ? page.getByRole("dialog", { name: "Ask Helm" }) : page.getByRole("complementary", { name: "Ask Helm" });
  await expect(chat.getByText("You asked: What is late?")).toBeVisible();
  await expect(chat.getByText("Take out the trash")).toBeVisible();
  await chat.getByRole("button", { name: "Undo" }).click();
  await expect(chat.getByText("Undone")).toBeVisible();
  await chat.getByRole("button", { name: /Approvals/ }).click();
  await expect(chat.getByText("Apply the new plan?")).toBeVisible();
  await chat.getByRole("button", { name: "Cancel" }).click();
  await shot(page, info.project.name, "2-chat");
});

test("speaking to Helm cleans up, offers Show original, and waits for Send to Helm", async ({ page }, info) => {
  const mobile = info.project.name === "iphone";
  await page.addInitScript(() => {
    class FakeRecorder {
      state = "inactive"; mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["x"]) }); this.onstop?.(); }
    }
    Object.assign(window, { MediaRecorder: FakeRecorder });
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
  });
  let sent = 0;
  await page.route("**/api/chat/today*", (r) => r.fulfill({ json: { thread: null, messages: [], proposals: [] } }));
  await page.route("**/api/chat/message", (r) => { sent++; return r.fulfill({ json: { thread: null, user_message: { id: "u", role: "user", content: "ok" }, assistant_message: { id: "a", role: "assistant", content: "ok" }, proposal: null, mutated: false } }); });
  await page.route("**/api/ai/transcribe", (r) => r.fulfill({ json: { text: "uh move trash to tomorrow" } }));
  await page.route("**/api/ai/clean-dictation", (r) => r.fulfill({ json: { lines: ["Move trash to tomorrow."] } }));
  await page.goto("/helm");
  const scope = mobile ? page : page.getByRole("complementary", { name: "Ask Helm" });
  await scope.getByRole("button", { name: "Speak to Helm" }).click();
  const voice = page.getByRole("dialog", { name: "Voice capture" });
  await expect(voice.getByText("Listening…")).toBeVisible();
  await voice.getByRole("button", { name: "Stop recording" }).click();
  const review = page.getByRole("dialog", { name: "Review transcript" });
  await expect(review.getByRole("textbox", { name: "Voice transcript" })).toHaveValue("Move trash to tomorrow.");
  await review.getByRole("button", { name: "Show original" }).click();
  await expect(review.getByRole("textbox", { name: "Voice transcript" })).toHaveValue("uh move trash to tomorrow");
  expect(sent).toBe(0);
});

// Ryan, 2026-12-22: say which work is behind the focus card, and let him look at the whole thing.
test("the picture's credit opens the whole work with its story", async ({ page }, info) => {
  await page.goto("/helm");
  await page.getByRole("button", { name: /^About the art: / }).click();
  const about = page.getByRole("dialog", { name: /^About the art: / });
  const picture = about.getByRole("img");
  await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(400);
  await expect(about.getByRole("link", { name: "See it at the museum" })).toHaveAttribute("href", /^https:\/\/www\.(nga\.gov|metmuseum\.org)\//);
  await page.screenshot({ path: `test-results/screens/${info.project.name}-art.png` });
  await about.getByRole("button", { name: "Close" }).click();
  await expect(about).toHaveCount(0);
});

test("Today Stories strip shows Resolutions by section, Bible Study highlight, and Project Focus", async ({ page, context }, info) => {
  const call = await rest(context);
  const [{ id: areaId }] = await call<{ id: string }>("areas?select=id&limit=1");
  const prevDocs = await call<{ id: string; body: string }>("life_plan_docs?slug=eq.resolutions&select=id,body");
  const prevBody = prevDocs[0]?.body ?? null;

  const resolutionsBody =
    "<h2>Faith</h2><ul><li>First fruits of the morning — Open Scripture before email.</li><li>Protect Sunday rest.</li></ul><h2>Family</h2><ul><li>Phones away at 5:30 PM.</li></ul>";
  if (prevBody !== null) {
    await call("life_plan_docs?slug=eq.resolutions", { body: resolutionsBody }, "PATCH");
  } else {
    await call("life_plan_docs", { slug: "resolutions", title: "Resolutions", body: resolutionsBody });
  }
  const [proj] = await call<{ id: string }>("projects?select=id", {
    area_id: areaId,
    title: uid("Helm Stories"),
    purpose: "Keep resolutions and highlights right on Today.",
    status: "active",
  });

  try {
    await page.goto("/helm");
    const stories = page.getByRole("region", { name: "Your stories" });
    await expect(stories.getByRole("button", { name: /Resolutions · Faith/ })).toBeVisible();
    await expect(stories.getByRole("button", { name: /Resolutions · Family/ })).toBeVisible();
    await expect(stories.getByRole("button", { name: /Project Focus/ })).toBeVisible();

    await stories.getByRole("button", { name: /Resolutions · Faith/ }).click();
    const reader = page.getByRole("dialog", { name: "Resolutions · Faith" });
    await expect(reader.getByText("First fruits of the morning")).toBeVisible();
    await reader.getByRole("button", { name: "Next", exact: true }).click();
    await expect(reader.getByText("Protect Sunday rest.")).toBeVisible();
    await reader.getByRole("button", { name: "Family", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Resolutions · Family" }).getByText("Phones away at 5:30 PM.")).toBeVisible();
    await page.screenshot({ path: `test-results/screens/${info.project.name}-today-story-reader.png` });
    await page.getByRole("button", { name: "Close story" }).click();
    await expect(page.getByRole("dialog", { name: /Resolutions/ })).toHaveCount(0);
  } finally {
    await call(`projects?id=eq.${proj.id}`, {}, "DELETE");
    if (prevBody !== null) {
      await call(`life_plan_docs?slug=eq.resolutions`, { body: prevBody }, "PATCH");
    } else {
      await call(`life_plan_docs?slug=eq.resolutions`, {}, "DELETE");
    }
  }
});
