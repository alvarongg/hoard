import { request, type FullConfig } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const AUTH_STATE = 'test-results/.auth/state.json';

/**
 * Signs in once through the API and stores the session cookie so every spec
 * starts authenticated. Credentials come from E2E_USER / E2E_PASSWORD.
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL ?? process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost';
  const username = process.env.E2E_USER;
  const password = process.env.E2E_PASSWORD;
  if (!username || !password) {
    throw new Error('Set E2E_USER and E2E_PASSWORD to run the E2E suite (the app requires sign-in).');
  }
  const ctx = await request.newContext({ baseURL });
  const res = await ctx.post('/api/auth/login', { data: { username, password } });
  if (!res.ok()) {
    throw new Error(`E2E login failed: HTTP ${res.status()}`);
  }
  mkdirSync(dirname(AUTH_STATE), { recursive: true });
  await ctx.storageState({ path: AUTH_STATE });
  await ctx.dispose();
}
