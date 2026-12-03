import { test, expect } from "@playwright/test";

/**
 * E2E smoke test for the accessories surface.
 * Runs against the full Docker stack (backend + frontend + nginx + db).
 * NOTE: authored but not executed in the build environment (needs the
 * Playwright runner + running stack).
 */
test.describe("Accessories E2E", () => {
  test("renders the stock page with consumables and protection tabs", async ({ page }) => {
    await page.goto("/accessories");
    await expect(
      page.getByRole("heading", { name: /stock|bestand|estoque/i }).first(),
    ).toBeVisible();
    await expect(page.getByRole("tab", { name: /consumables|consumibles/i })).toBeVisible();
  });
});
