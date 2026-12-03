import { defineConfig, devices } from '@playwright/test';

/** Standalone config for tests/e2e/theme-contrast.spec.ts (no global login). */
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /theme-contrast\.spec\.ts/,
  reporter: 'list',
  use: { baseURL: process.env.BASE_URL ?? 'http://localhost' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
