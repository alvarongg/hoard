import { test, expect } from '@playwright/test';
import { languageGroup, switchLanguage } from './helpers';

/**
 * E2E tests for internationalization (i18n) — language switching ES ↔ EN.
 * The language buttons live in Settings > General.
 * Runs against the full Docker stack (backend + frontend + nginx + db).
 */

test.describe('i18n Language Switching', () => {
  test('language selector is in Settings with ES and EN buttons', async ({ page }) => {
    await page.goto('/settings/general');
    const group = languageGroup(page);
    await expect(group).toBeVisible();
    await expect(group.getByRole('button', { name: 'ES' })).toBeVisible();
    await expect(group.getByRole('button', { name: 'EN' })).toBeVisible();
  });

  test('the header no longer carries the language selector', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('navigation').first()).toBeVisible();
    await expect(languageGroup(page)).toHaveCount(0);
  });

  test('switching to EN shows English navigation labels', async ({ page }) => {
    await page.goto('/');
    await switchLanguage(page, 'EN');

    const nav = page.getByRole('navigation', { name: /main navigation/i });
    await expect(nav.getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Collections' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Catalogs', exact: true })).toBeVisible();
  });

  test('switching to ES shows Spanish navigation labels', async ({ page }) => {
    await page.goto('/');
    await switchLanguage(page, 'ES');

    const nav = page.getByRole('navigation', { name: /navegación principal/i });
    await expect(nav.getByRole('link', { name: 'Inicio' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Colecciones' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Catálogos', exact: true })).toBeVisible();
  });

  test('switching to EN shows English home page content', async ({ page }) => {
    await page.goto('/');
    await switchLanguage(page, 'EN');

    await expect(page.getByRole('heading', { name: /welcome to h\.o\.a\.r\.d\./i })).toBeVisible();
    await expect(page.getByTestId('widget-summary').getByRole('heading', { name: 'Summary' })).toBeVisible();
    await expect(page.getByTestId('widget-wishlist').getByRole('heading', { name: 'Wishlist' })).toBeVisible();
  });

  test('switching to ES shows Spanish home page content', async ({ page }) => {
    await page.goto('/');
    await switchLanguage(page, 'ES');

    await expect(page.getByRole('heading', { name: /bienvenido a h\.o\.a\.r\.d\./i })).toBeVisible();
    await expect(page.getByTestId('widget-summary').getByRole('heading', { name: 'Resumen' })).toBeVisible();
    await expect(page.getByTestId('widget-wishlist').getByRole('heading', { name: 'Lista de deseos' })).toBeVisible();
  });

  test('language choice persists across pages', async ({ page }) => {
    await page.goto('/');
    await switchLanguage(page, 'ES');
    await page.goto('/collections');

    await expect(page.getByRole('heading', { name: 'Colecciones', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /crear colección/i })).toBeVisible();

    await page.goto('/settings/general');
    await expect(languageGroup(page).getByRole('button', { name: 'ES' })).toHaveAttribute('aria-pressed', 'true');
    await expect(languageGroup(page).getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('can toggle between ES and EN multiple times', async ({ page }) => {
    await page.goto('/settings/general');
    const group = languageGroup(page);
    for (const code of ['EN', 'ES', 'EN'] as const) {
      await group.getByRole('button', { name: code }).click();
      await expect(group.getByRole('button', { name: code })).toHaveAttribute('aria-pressed', 'true');
    }
  });

  test('collections page buttons change language', async ({ page }) => {
    await page.goto('/collections');
    await switchLanguage(page, 'EN');
    await expect(page.getByRole('button', { name: /create collection/i })).toBeVisible();

    await switchLanguage(page, 'ES');
    await expect(page.getByRole('button', { name: /crear colección/i })).toBeVisible();
  });
});
