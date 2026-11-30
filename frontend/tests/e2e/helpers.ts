import { expect, type Page } from '@playwright/test';

/** Language buttons live in Settings > General (not in the header any more). */
export function languageGroup(page: Page) {
  return page.getByRole('group', { name: /language|idioma/i });
}

/**
 * Switch the UI language from Settings and come back to the page the test was on.
 * The choice is persisted by i18next, so the returned page renders in that language.
 */
export async function switchLanguage(page: Page, code: 'ES' | 'EN'): Promise<void> {
  const back = new URL(page.url()).pathname;
  await page.goto('/settings/general');
  const button = languageGroup(page).getByRole('button', { name: code });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await page.goto(back);
}
