import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/**
 * Theme audit: walks every router route in light and dark at three viewports,
 * runs axe-core `color-contrast`, and checks every <select> keeps its text clear
 * of the dropdown arrow. READ-ONLY: only GET navigation, nothing is written.
 *
 * Opt in with THEME_AUDIT=1. Parameters (env):
 *   BASE_URL / PLAYWRIGHT_BASE_URL  app origin (default http://localhost)
 *   THEME_TOKEN    signed session token (cookie `hoard_session`); optional when
 *                  the project storageState is already authenticated
 *   THEME_THEMES   "light,dark" (default both)
 *   THEME_VIEWPORTS "1920x1080,1280x800,390x844" (default these three)
 *   THEME_ROUTES   comma separated route filter (substring match)
 *   THEME_REPORT_DIR  output dir (default test-results/theme-audit)
 *   THEME_LABEL    report file prefix, e.g. "before" / "after"
 */

const enabled = process.env.THEME_AUDIT === '1';
const baseURL = process.env.BASE_URL ?? process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost';
const token = process.env.THEME_TOKEN;
const reportDir = process.env.THEME_REPORT_DIR ?? 'test-results/theme-audit';
const label = process.env.THEME_LABEL ?? 'run';
const themes = (process.env.THEME_THEMES ?? 'light,dark').split(',').map((s) => s.trim());
const viewports = (process.env.THEME_VIEWPORTS ?? '1920x1080,1280x800,390x844')
  .split(',')
  .map((v) => {
    const [width, height] = v.trim().split('x').map(Number);
    return { width, height };
  });
const routeFilter = (process.env.THEME_ROUTES ?? '').split(',').filter(Boolean);
const MIN_ARROW_CLEARANCE_PX = 32;
const KEY_SHOTS = ['/', '/wishlist', '/settings'];

const require = createRequire(import.meta.url);

interface Violation {
  route: string;
  theme: string;
  viewport: string;
  selector: string;
  ratio: number | null;
  expected: number | null;
  fg: string;
  bg: string;
}
interface SelectIssue {
  route: string;
  theme: string;
  viewport: string;
  selector: string;
  reason: string;
}

async function discoverRoutes(api: APIRequestContext): Promise<string[]> {
  const first = async (path: string): Promise<string | null> => {
    const res = await api.get(path).catch(() => null);
    if (!res || !res.ok()) return null;
    const body: unknown = await res.json();
    const list = Array.isArray(body)
      ? body
      : ((body as { items?: unknown[] }).items ?? (body as { data?: unknown[] }).data ?? []);
    const entry = (list as Array<{ id?: string }>)[0];
    return entry?.id ?? null;
  };
  const routes = [
    '/', '/collections', '/catalogs', '/catalogs/manage', '/suppliers', '/wishlist', '/search',
    '/my-items', '/stats', '/pending', '/loans', '/maintenance', '/accessories', '/export',
    '/import', '/trash', '/price-import', '/settings', '/settings/catalog-import',
    '/settings/backups', '/locations', '/labels', '/audits', '/scan', '/login',
  ];
  const collectionId = await first('/api/collections');
  if (collectionId) {
    routes.push(`/collections/${collectionId}`, `/collections/${collectionId}/gaps`,
      `/collections/${collectionId}/shelf`);
  }
  const catalogId = await first('/api/catalogs');
  if (catalogId) routes.push(`/catalogs/${catalogId}`);
  const wishlistId = await first('/api/wishlist');
  if (wishlistId) routes.push(`/wishlist/${wishlistId}`);
  const locationId = await first('/api/locations');
  if (locationId) routes.push(`/locations/${locationId}`);
  const auditId = await first('/api/audits');
  if (auditId) routes.push(`/audits/${auditId}`);
  for (const tab of ['general', 'users', 'fx']) routes.push(`/settings/${tab}`);
  routes.push('/dashboard/value');
  return routes.filter((r) => routeFilter.length === 0 || routeFilter.some((f) => r.includes(f)));
}

async function auditSelects(page: Page): Promise<string[]> {
  return page.evaluate((minClearance: number) => {
    const problems: string[] = [];
    document.querySelectorAll('select').forEach((el, index) => {
      const select = el as HTMLSelectElement;
      const style = getComputedStyle(select);
      if (style.display === 'none' || select.offsetParent === null || select.multiple) return;
      const name = select.id ? `#${select.id}` : `select[${index}]`;
      const padRight = parseFloat(style.paddingRight);
      if (style.appearance !== 'none') problems.push(`${name}: native arrow still rendered`);
      if (padRight < minClearance) problems.push(`${name}: padding-right ${padRight}px < ${minClearance}px`);
      if (style.backgroundImage === 'none') problems.push(`${name}: no arrow icon`);
      if (style.textOverflow !== 'ellipsis') problems.push(`${name}: no text-overflow ellipsis`);
      // Text region = box minus padding; the arrow lives inside the right padding.
      const textRight = select.getBoundingClientRect().right - padRight;
      const arrowLeft = select.getBoundingClientRect().right - 0.625 * 16 - 1.25 * 16;
      if (textRight > arrowLeft + 1) problems.push(`${name}: text region reaches arrow`);
    });
    return problems;
  }, MIN_ARROW_CLEARANCE_PX);
}

test.describe('theme contrast + select overflow', () => {
  test.skip(!enabled, 'set THEME_AUDIT=1 to run the theme audit');
  test.describe.configure({ mode: 'serial', timeout: 15 * 60 * 1000 });

  test('audit all routes', async ({ browser, playwright }) => {
    mkdirSync(`${reportDir}/screens`, { recursive: true });
    const headers = token ? { Cookie: `hoard_session=${token}` } : undefined;
    const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: headers });
    const routes = await discoverRoutes(api);
    const violations: Violation[] = [];
    const selectIssues: SelectIssue[] = [];
    const errors: string[] = [];
    const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

    for (const theme of themes) {
      for (const viewport of viewports) {
        const context = await browser.newContext({ baseURL, viewport });
        if (token) {
          await context.addCookies([
            { name: 'hoard_session', value: token, url: baseURL },
          ]);
        }
        await context.addInitScript((value: string) => {
          localStorage.setItem('hoard.theme', value);
        }, theme);
        const page = await context.newPage();
        const vp = `${viewport.width}x${viewport.height}`;
        for (const route of routes) {
          try {
            await page.goto(route, { waitUntil: 'networkidle', timeout: 30000 });
            await page.waitForTimeout(700);
            const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
            expect(isDark).toBe(theme === 'dark');
            await page.evaluate(axeSource);
            const result = await page.evaluate(async () => {
              const axe = (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: Array<{ nodes: Array<{ target: string[]; any: Array<{ data: Record<string, unknown> | null }> }> }> }> } }).axe;
              return axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] } });
            });
            for (const v of result.violations) {
              for (const node of v.nodes) {
                const data = node.any[0]?.data ?? {};
                violations.push({
                  route, theme, viewport: vp, selector: node.target.join(' '),
                  ratio: typeof data.contrastRatio === 'number' ? data.contrastRatio : null,
                  expected: data.expectedContrastRatio ? parseFloat(String(data.expectedContrastRatio)) : null,
                  fg: String(data.fgColor ?? ''), bg: String(data.bgColor ?? ''),
                });
              }
            }
            for (const reason of await auditSelects(page)) {
              const [selector, ...rest] = reason.split(': ');
              selectIssues.push({ route, theme, viewport: vp, selector, reason: rest.join(': ') });
            }
            if (KEY_SHOTS.includes(route) && viewport.width !== 1280) {
              const name = `${label}-${theme}-${vp}-${route.replace(/\W+/g, '_') || 'home'}.png`;
              await page.screenshot({ path: `${reportDir}/screens/${name}`, fullPage: false });
            }
          } catch (error) {
            errors.push(`${theme} ${vp} ${route}: ${(error as Error).message.split('\n')[0]}`);
          }
        }
        await context.close();
      }
    }
    await api.dispose();

    const byRoute: Record<string, Record<string, number>> = {};
    for (const v of violations) {
      byRoute[v.route] ??= {};
      byRoute[v.route][v.theme] = (byRoute[v.route][v.theme] ?? 0) + 1;
    }
    writeFileSync(`${reportDir}/${label}.json`, JSON.stringify({
      baseURL, routes, themes, viewports, violations, selectIssues, errors, byRoute,
    }, null, 2));
    // eslint-disable-next-line no-console
    console.log(`routes=${routes.length} violations=${violations.length} selectIssues=${selectIssues.length} errors=${errors.length}`);
    expect(errors, 'navigation errors').toEqual([]);
    expect(selectIssues, 'select overflow').toEqual([]);
    expect(violations, 'color-contrast').toEqual([]);
  });
});
