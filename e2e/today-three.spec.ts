import { expect, test } from "@playwright/test";
import { localToday, rest, shiftDays, uid } from "./helpers";

// B6: Today's top 3 sit at the top of Today (and only there), and End the day decides the rest.

test.beforeEach(async ({ context }) => {
  // Start each run with no picks for today, so earlier runs don't fill the three.
  const call = await rest(context);
  await call(`items?picked_for=eq.${localToday()}`, { picked_for: null, pick_rank: null }, "PATCH");
});

// Redesign (2026-12-16): Today's top 3 left the hub; it is picked from the task card.
test("pick three for today from the task card", async ({ page }) => {
  const today = localToday();
  const call = await rest(page.context());
  const [a, b, c, d] = ["Long run", "Stretch", "Plan meals", "Fold laundry"].map((t) => uid(t));
  for (const title of [a, b, c, d]) await call("items", { title, due_date: today });

  await page.goto("/actions?show=today");
  const card = page.getByRole("dialog", { name: "Task", exact: true });
  const close = () => card.getByRole("button", { name: "Close" }).first().click().catch(() => {});
  for (const title of [a, b, c]) {
    await page.getByRole("button", { name: title }).first().click();
    await card.getByRole("button", { name: "Add to Today's top 3" }).click();
    await expect(card.getByRole("button", { name: "Remove from Today's top 3" })).toBeVisible();
    await close();
    await expect.poll(async () => (await call(`items?picked_for=eq.${today}&title=eq.${encodeURIComponent(title)}&select=id`)).length).toBe(1);
  }
  // Three picked: the fourth task's card no longer offers it.
  await page.getByRole("button", { name: d }).first().click();
  await expect(card.getByRole("button", { name: "Add to Today's top 3" })).toHaveCount(0);
  await close();
  const picked = await call<{ title: string; pick_rank: number }>(`items?picked_for=eq.${today}&select=title,pick_rank&order=pick_rank`);
  expect(picked.map((p) => p.title)).toEqual([a, b, c]);

  // And the card takes one out again.
  await page.reload();
  await page.getByRole("button", { name: b }).first().click();
  await card.getByRole("button", { name: "Remove from Today's top 3" }).click();
  await close();
  await expect.poll(async () => (await call(`items?picked_for=eq.${today}&select=id`)).length).toBe(2);
});

test("Workday wrap and Daily review: done, reschedule, tomorrow's first focus, notification times, close", async ({ page, context }, info) => {
  const today = localToday();
  const [y, m, d] = today.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const nextWork = shiftDays(today, dow === 5 ? 3 : dow === 6 ? 2 : 1);
  const call = await rest(context);
  await call("days_off?id=not.is.null", {}, "DELETE");
  await call(`day_checkins?day=eq.${today}`, {}, "DELETE");
  const [done, later] = [uid("Call the plumber"), uid("Write the report")];
  const [doneRow] = await call<{ id: string }>("items?select=id", { title: done, due_date: today });
  const [laterRow] = await call<{ id: string }>("items?select=id", { title: later, due_date: today });

  await page.route("**/api/wrap/suggest", (r) =>
    r.fulfill({ json: { day: today, suggestions: { [doneRow.id]: nextWork, [laterRow.id]: nextWork } } }),
  );
  await page.route("**/api/review/tonight", (r) =>
    r.fulfill({ json: { day: today, tonight_note: "Family dinner at 6 PM.", cached: false } }),
  );

  // /actions?close=1 redirects to /helm?close=1 (opening Workday wrap on weekdays or Daily review on weekends).
  await page.goto("/actions?close=1");
  await expect(page).toHaveURL(/\/helm\?close=1/);
  await expect(page.getByRole("dialog", { name: /Workday wrap|Daily review/ })).toBeVisible();

  // Open Workday wrap directly: mark `done` done, reschedule `later` to next workday, set `later` as next workday's focus.
  await page.goto("/helm?wrap=1");
  const wrap = page.getByRole("dialog", { name: "Workday wrap" });
  await expect(wrap.getByText("That's a wrap.")).toBeVisible();
  await wrap.getByRole("button", { name: `Mark ${done} done` }).click();
  await wrap.getByRole("combobox", { name: `Reschedule ${later}` }).selectOption(nextWork);
  await wrap.getByRole("button", { name: /Accept all/ }).click();
  await expect(wrap.getByRole("heading", { name: /Clear Teamwork/ })).toBeVisible();
  await wrap.getByRole("button", { name: "Continue" }).click();
  await expect(wrap.getByRole("heading", { name: /Start tomorrow/ })).toBeVisible();
  await wrap.getByRole("radio", { name: new RegExp(later) }).click();
  await expect(wrap.getByRole("radio", { name: new RegExp(later) })).toHaveAttribute("aria-checked", "true");
  await wrap.getByRole("button", { name: /Set focus & finish/ }).click();
  await expect(wrap).toHaveCount(0);

  // Open Daily review: save notification time, rate Faith 5/5, mark value lived, finish review.
  await page.goto("/helm?review=1");
  const daily = page.getByRole("dialog", { name: "Daily review" });
  await expect(daily.getByText("Today in review")).toBeVisible();
  const at = info.project.name === "mac" ? "16:15" : "16:45";
  await daily.getByText("Notification times").click();
  const saved = page.waitForResponse((r) => r.url().includes("/rest/v1/user_settings") && r.request().method() === "POST");
  await daily.getByLabel("Workday wrap (weekdays) at").fill(at);
  expect((await saved).ok()).toBe(true);
  await daily.getByLabel("Rate Faith out of 5").selectOption("5");
  await daily.getByRole("radio", { name: "Lived it" }).click();
  await daily.getByRole("button", { name: /Finish review/ }).click();
  await expect(daily).toHaveCount(0);

  const [row] = await call<{ due_date: string; picked_for: string; pick_rank: number }>(`items?id=eq.${laterRow.id}&select=due_date,picked_for,pick_rank`);
  expect(row.due_date).toBe(nextWork);
  expect(row.pick_rank).toBe(1);
  const [finished] = await call<{ done_at: string | null }>(`items?id=eq.${doneRow.id}&select=done_at`);
  expect(finished.done_at).not.toBeNull();
  const [checkin] = await call<{ closed_at: string | null; value_lived: string; area_ratings: Record<string, number> }>(
    `day_checkins?day=eq.${today}&select=closed_at,value_lived,area_ratings`);
  expect(checkin.closed_at).not.toBeNull();
  expect(checkin.value_lived).toBe("yes");
  expect(Object.values(checkin.area_ratings)).toContain(5);

  // The hub's Daily Review card opens it again (the day is closed now) and keeps the saved notification time.
  await page.goto("/helm");
  const review = page.getByRole("region", { name: "Daily Review" });
  await expect(review).toContainText("✓ Day closed");
  await review.getByRole("button", { name: "Open Daily Review again" }).click();
  const reopened = page.getByRole("dialog", { name: "Daily review" });
  await reopened.getByText("Notification times").click();
  await expect(reopened.getByLabel("Workday wrap (weekdays) at")).toHaveValue(at);

  await call(`items?id=in.(${doneRow.id},${laterRow.id})`, {}, "DELETE");
});

test("Part 5: Workday wrap, Daily review (Core 4 /5, Personal Dev, Tonight), and Days off", async ({ page, context }, info) => {
  const day = localToday();
  const call = await rest(context);
  await call(`days_off?id=not.is.null`, {}, "DELETE");
  await call(`day_checkins?day=eq.${day}`, {}, "DELETE");
  await call(`notes?entry_date=eq.${day}`, {}, "DELETE");

  const [openPersonal] = await call<{ id: string }>("items?select=id", { title: uid(`Wrap personal ${info.project.name}`), due_date: day });
  const [openWork] = await call<{ id: string }>("items?select=id", { title: uid(`Wrap work ${info.project.name}`), due_date: day, work: true });

  await page.route("**/api/wrap/suggest", (r) => r.fulfill({ json: { day, suggestions: { [openPersonal.id]: shiftDays(day, 1) } } }));
  await page.route("**/api/review/tonight", (r) => r.fulfill({ json: { day, tonight_note: "Quiet evening with family.", cached: false } }));

  // 1. Workday wrap (opened via ?wrap=1 so it runs on any day of the week in CI).
  await page.goto("/helm?wrap=1");
  const wrap = page.getByRole("dialog", { name: "Workday wrap" });
  await expect(wrap.getByText("That's a wrap.")).toBeVisible();
  await wrap.getByRole("button", { name: /Accept all|Continue/ }).click();
  await expect(wrap.getByRole("heading", { name: /Clear Teamwork/ })).toBeVisible();
  await wrap.getByRole("button", { name: /Remove .* from Teamwork/ }).first().click();
  await wrap.getByRole("button", { name: "Continue" }).click();
  await expect(wrap.getByRole("heading", { name: /Start tomorrow/ })).toBeVisible();
  await wrap.getByRole("button", { name: /Set focus & finish/ }).click();
  await expect(wrap).toHaveCount(0);

  // 2. Daily review: Core 4 out of 5, value check, win, Personal Development, Tonight.
  await page.goto("/helm?review=1");
  const review = page.getByRole("dialog", { name: "Daily review" });
  await expect(review.getByText("done today")).toBeVisible();
  await review.getByLabel("Rate Faith out of 5").selectOption("5");
  await review.getByRole("radio", { name: "Lived it" }).click();
  await review.getByRole("textbox", { name: "What did I read, hear, or practice?" }).fill("Read Atomic Habits ch 4");
  await review.getByRole("textbox", { name: "Key idea" }).fill("Make the cue obvious.");
  await expect(review.getByText("Quiet evening with family.")).toBeVisible();
  await review.getByRole("button", { name: /Finish review/ }).click();
  await expect(review).toHaveCount(0);

  const [chk] = await call<{ wrapped_at: string | null; closed_at: string | null; rating_scale: number; area_ratings: Record<string, number> }>(
    `day_checkins?day=eq.${day}&select=wrapped_at,closed_at,rating_scale,area_ratings`,
  );
  expect(chk.wrapped_at).not.toBeNull();
  expect(chk.closed_at).not.toBeNull();
  expect(chk.rating_scale).toBe(5);
  expect(Object.values(chk.area_ratings)).toContain(5);

  // 3. Days off: set today off, verify "· Day off" shows and Workday wrap hides while Daily Review stays.
  await page.goto("/helm");
  await page.getByRole("button", { name: "Manage days off" }).click();
  const offDlg = page.getByRole("dialog", { name: "Days off" });
  await offDlg.getByRole("button", { name: "Add day off" }).click();
  await offDlg.getByRole("button", { name: "Close days off" }).click();
  await expect(page.getByText(/· Day off/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Workday wrap" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Daily Review" })).toBeVisible();

  // Clean up test rows.
  await call(`days_off?id=not.is.null`, {}, "DELETE");
  await call(`items?id=in.(${openPersonal.id},${openWork.id})`, {}, "DELETE");
});

