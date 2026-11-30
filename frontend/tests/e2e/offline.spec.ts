import { test, expect } from '@playwright/test';

/**
 * Offline mode: a mutation made without connection is queued, shown right
 * away, and applied when the connection returns (Task 43.10).
 */
test.describe('Offline queue', () => {
  test('creates a collection offline and syncs it on reconnect', async ({ page, context }) => {
    const name = `Offline ${Date.now()}`;

    // Load the page online so its data is cached.
    await page.goto('/collections');
    await expect(
      page.getByRole('heading', { name: /collections/i, level: 1 }),
    ).toBeVisible();

    await context.setOffline(true);
    await expect(page.getByRole('status').filter({ hasText: /offline|sin conexi/i })).toBeVisible();

    // Create while offline (Multi Category needs no sub-category).
    await page.getByRole('button', { name: /create collection/i }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name').fill(name);
    await dialog.getByLabel('Type').selectOption({ label: 'Multi Category' });
    await dialog.getByRole('button', { name: /save/i }).click();
    await expect(dialog).toBeHidden({ timeout: 8000 });

    // Optimistic row + queued operation visible in the sync panel.
    await expect(page.getByRole('heading', { name })).toBeVisible();
    const panelToggle = page.getByRole('button', { name: /sync status|estado de sincron/i });
    await expect(panelToggle).toContainText('(1)');

    // Back online: the queue drains and the pending count disappears.
    await context.setOffline(false);
    await expect(panelToggle).toBeHidden({ timeout: 15000 });

    // The collection really exists on the server.
    await page.reload();
    await expect(page.getByRole('heading', { name })).toBeVisible();

    // Cleanup.
    page.on('dialog', (d) => d.accept());
    await page.getByRole('button', { name: new RegExp(`delete ${name}`, 'i') }).click();
    await expect(page.getByRole('heading', { name })).toHaveCount(0);
  });
});
