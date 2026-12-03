import { test, expect } from "@playwright/test";

/**
 * Regression: "Add consumable" must open a dialog that stays open (it used to close
 * immediately under React StrictMode) and the created consumable must be listed.
 * The dev server runs StrictMode, which is what exposed the bug.
 * Runs against the full stack; the test removes what it creates.
 */
test.describe("Consumables E2E", () => {
  test("add consumable opens a persistent dialog, saves and deletes", async ({ page }) => {
    const name = `E2E consumable ${Date.now()}`;
    await page.goto("/accessories");
    await page.getByRole("button", { name: /add consumable|agregar consumible/i }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(500);
    await expect(dialog).toBeVisible();

    await dialog.getByLabel(/^(name|nombre)/i).fill(name);
    const created = page.waitForResponse(
      (r) => r.url().includes("/api/consumables") && r.request().method() === "POST",
    );
    await dialog.getByRole("button", { name: /save|guardar/i }).click();
    expect((await created).status()).toBe(201);
    await expect(page.getByRole("heading", { name })).toBeVisible();

    await page.getByRole("button", { name: new RegExp(`(delete|eliminar).*${name}`, "i") }).click();
    await page.getByRole("dialog").getByRole("button", { name: /delete|eliminar/i }).click();
    await expect(page.getByRole("heading", { name })).toHaveCount(0);
  });
});
