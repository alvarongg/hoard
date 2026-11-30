import { test, expect } from '@playwright/test';

/**
 * Sign-in, the administration module (Settings) and the new price/FX surfaces.
 * Uses the stored admin session unless a test opts out.
 */

test.describe('Sign in', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('anonymous visitors are sent to the login page', async ({ page }) => {
    await page.goto('/collections');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByLabel(/usuario|username/i)).toBeVisible();
  });

  test('wrong credentials show an error and stay on the login page', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/usuario|username/i).fill('nadie');
    await page.getByLabel(/contraseña|password/i).fill('incorrecta-123');
    await page.getByRole('button', { name: /ingresar|sign in/i }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('valid credentials open the app and sign-out returns to login', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/usuario|username/i).fill(process.env.E2E_USER ?? '');
    await page.getByLabel(/contraseña|password/i).fill(process.env.E2E_PASSWORD ?? '');
    await page.getByRole('button', { name: /ingresar|sign in/i }).click();
    await expect(page.getByRole('navigation').first()).toBeVisible();

    await page.getByRole('button', { name: /salir|sign out/i }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('Settings (administration module)', () => {
  test('groups every configuration area as tabs', async ({ page }) => {
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/settings\/general/);
    for (const name of [/general/i, /mi cuenta|my account/i, /usuarios|users/i, /cat[aá]logos|catalogs/i,
      /datos|data/i, /extensi[oó]n|extension/i, /cotizaci[oó]n|exchange rate/i]) {
      await expect(page.getByRole('tab', { name })).toBeVisible();
    }
  });

  test('admin can open the users tab and the user table is shown', async ({ page }) => {
    await page.goto('/settings/users');
    await expect(page.getByRole('grid').first()).toBeVisible();
  });

  test('exchange-rate tab lists the dollar rates', async ({ page }) => {
    await page.goto('/settings/fx');
    await expect(page.getByRole('table').first()).toBeVisible();
  });

  test('extension tab can create and revoke a key', async ({ page }) => {
    await page.goto('/settings/extension');
    await page.getByRole('button', { name: /crear clave|create key/i }).click();
    await expect(page.getByText(/hoard_/).first()).toBeVisible();
    await page.getByRole('button', { name: /revocar|revoke/i }).first().click();
  });

  test('catalog structure graph renders', async ({ page }) => {
    await page.goto('/settings/catalogs');
    await expect(page.locator('.react-flow')).toBeVisible();
  });
});
