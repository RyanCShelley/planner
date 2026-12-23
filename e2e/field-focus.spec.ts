import { expect, test, type Locator } from "@playwright/test";
import { openCapture } from "./helpers";

// A focused field never gets the browser-style box drawn around it (Ryan, 2026-12-22); buttons keep their keyboard ring.
const outline = (field: Locator) => field.evaluate((el) => getComputedStyle(el).outlineStyle);

test("focused fields show no box, and keyboard focus on a button still does", async ({ page }) => {
  await page.goto("/actions?show=all");
  const ask = page.getByRole("textbox", { name: "Ask Helm" }).filter({ visible: true }).first();
  if (page.viewportSize()!.width < 768) {
    await ask.click();
    await expect(ask).toBeFocused();
    expect(await outline(ask)).toBe("none");
    await page.keyboard.press("Tab");
    expect(await outline(page.locator(":focus"))).toBe("solid");
  }

  await openCapture(page);
  const capture = page.getByRole("dialog", { name: "Quick Capture" });
  const draft = capture.getByRole("textbox", { name: "Task text" });
  await draft.click();
  expect(await outline(draft)).toBe("none");
  await capture.getByRole("button", { name: /^More options/ }).click();
  const notes = capture.getByRole("textbox", { name: "Notes and links" });
  await notes.click();
  expect(await outline(notes)).toBe("none");

  // A field with no focus styling of its own: no box, and its border turns blue.
  await page.goto("/settings");
  const rules = page.getByRole("textbox", { name: "Instructions for Helm" });
  await rules.click();
  expect(await outline(rules)).toBe("none");
  await expect(rules).toHaveCSS("border-top-color", "rgb(23, 101, 192)");
});
