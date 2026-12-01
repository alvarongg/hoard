import { test, expect } from "@playwright/test";

// End-to-end smoke of the collector-workflow flows against the live stack.
// Assumes the NES official catalog has been loaded (many catalog items exist).

const uniq = () => `E2E ${Date.now()}-${Math.floor(Math.random() * 1e4)}`;

test.describe("Collector workflow E2E", () => {
  test("create a collection (choose Multi Category, no modal auto-close)", async ({
    page,
  }) => {
    await page.goto("/collections");
    await page
      .getByRole("button", { name: /create collection|crear colección/i })
      .click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    const name = uniq();
    await dialog.getByLabel(/name|nombre/i).fill(name);
    // Selecting the type must NOT close the modal (regression guard).
    await dialog
      .getByLabel(/type|tipo/i)
      .selectOption({ label: "Multi Category" });
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: /save|guardar/i }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("heading", { name, level: 3 }),
    ).toBeVisible();
  });

  test("navigate catalog -> item detail -> add to collection", async ({
    page,
  }) => {
    // Ensure a collection exists.
    await page.goto("/collections");
    await page
      .getByRole("button", { name: /create collection|crear colección/i })
      .click();
    const dialog = page.getByRole("dialog");
    const colName = uniq();
    await dialog.getByLabel(/name|nombre/i).fill(colName);
    await dialog.getByLabel(/type|tipo/i).selectOption({ label: "Multi Category" });
    await dialog.getByRole("button", { name: /save|guardar/i }).click();
    await expect(dialog).toBeHidden();

    // Global catalog search: open the first item of the grid.
    await page.goto("/catalogs");
    const firstResult = page.locator('ul[aria-label] li a[href*="/items/"]').first();
    await expect(firstResult).toBeVisible({ timeout: 15000 });
    await firstResult.click();

    // On the item detail, open "Add to collection".
    await page
      .getByRole("button", { name: /add to collection|agregar a colección/i })
      .click();
    const addDialog = page.getByRole("dialog");
    await expect(addDialog).toBeVisible();

    // Choose the collection we just created and save.
    await addDialog
      .getByLabel(/collection|colección/i)
      .first()
      .selectOption({ label: colName });
    await addDialog
      .getByRole("button", { name: /^save$|^guardar$/i })
      .click();
    await expect(addDialog).toBeHidden({ timeout: 15000 });
  });

  test("pending page renders", async ({ page }) => {
    await page.goto("/pending");
    await expect(
      page.getByRole("heading", { name: /pending|pendientes/i, level: 1 }),
    ).toBeVisible();
  });
});
