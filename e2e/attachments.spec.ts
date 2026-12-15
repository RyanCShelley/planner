import { expect, test, type Page } from "@playwright/test";
import { rest, uid } from "./helpers";

// A made-up receipt photo, drawn in the browser so no image file is kept in the repo.
async function photo(page: Page) {
  const data = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 600; c.height = 800;
    const g = c.getContext("2d")!;
    g.fillStyle = "#f4efe6"; g.fillRect(0, 0, 600, 800);
    g.fillStyle = "#1d2b3a"; g.font = "bold 44px sans-serif"; g.fillText("HARBOR HARDWARE", 60, 110);
    g.font = "30px monospace";
    ["Deck screws   12.99", "Stain, 1 gal  38.50", "Brushes (3)    9.75", "", "TOTAL        61.24"].forEach((t, i) => g.fillText(t, 70, 240 + i * 60));
    return c.toDataURL("image/png").split(",")[1];
  });
  return { name: "receipt.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

const pdf = {
  name: "deck-plan.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"),
};

test("attach a photo and a PDF to a task, open, remove, and clean up on delete", async ({ page, context }, info) => {
  const call = await rest(context);
  const title = uid("Rebuild the back deck");
  const [item] = await call<{ id: string; user_id: string }>("items", { title });

  await page.goto("/actions?show=nodate");
  await page.getByRole("button", { name: title }).first().click();
  const card = page.getByRole("dialog");
  await expect(card.getByRole("textbox", { name: "Title" })).toHaveValue(title);

  // The paperclip opens the picker (on iPhone: Take Photo, Photo Library or Choose File).
  await expect(card.getByRole("button", { name: "Attach file" })).toBeVisible();
  await card.getByTestId("attach-input").setInputFiles([await photo(page), pdf]);
  const list = card.getByRole("region", { name: "Attachments" });
  await expect(list.getByRole("img", { name: "receipt.png" })).toBeVisible();
  await expect(list.getByText("deck-plan.pdf")).toBeVisible();
  await expect(list.getByText(/PDF · \d+ B/)).toBeVisible();
  await expect(card.getByRole("button", { name: "Attach file (2 attached)" })).toBeVisible();
  await card.screenshot({ path: `test-results/screens/${info.project.name}-attachments-card.png` });

  // The links are signed and work.
  const href = await list.getByRole("link", { name: /deck-plan\.pdf/ }).getAttribute("href");
  expect(href).toContain("/storage/v1/object/sign/attachments/");
  const got = await page.request.get(href!);
  expect(got.ok()).toBe(true);
  expect((await got.body()).toString()).toContain("%PDF");

  // Files Helm doesn't take are refused with a reason.
  await card.getByTestId("attach-input").setInputFiles({ name: "setup.exe", mimeType: "application/x-msdownload", buffer: Buffer.from("MZ") });
  await expect(card.getByRole("alert").filter({ hasText: /setup\.exe: Helm takes photos, PDFs/ })).toBeVisible();

  // The row shows a paperclip with the count.
  await card.getByRole("button", { name: "Close task" }).click();
  const row = page.getByRole("button", { name: title }).first();
  await expect(row.getByText("2 attached")).toBeAttached();
  await page.screenshot({ path: `test-results/screens/${info.project.name}-attachments-row.png` });

  // Remove the PDF: × then Remove.
  await row.click();
  await card.getByRole("button", { name: "Remove deck-plan.pdf" }).click();
  await card.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(list.getByText("deck-plan.pdf")).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Attach file (1 attached)" })).toBeVisible();
  expect((await call(`items?id=eq.${item.id}&select=attachment_count`))[0].attachment_count).toBe(1);

  // Deleting the task removes its files from storage too.
  await card.getByRole("button", { name: "More actions" }).click();
  await card.getByRole("button", { name: "Delete task" }).click();
  await card.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(card).toBeHidden();
  expect(await call(`item_attachments?item_id=eq.${item.id}`)).toEqual([]);
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const listed = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/list/attachments`, {
    method: "POST",
    headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prefix: `${item.user_id}/${item.id}/` }),
  });
  expect(listed.ok).toBe(true);
  expect(await listed.json()).toEqual([]);
});
