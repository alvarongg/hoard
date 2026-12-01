import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Catalog UX: global search + facets, back navigation with state, variants and
 * the admin photo editor. Runs against a stack with official catalogs loaded.
 */

import { deflateSync } from 'node:zlib';

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** A real, decodable 8x8 RGB PNG (the server re-encodes it with Pillow). */
function makePng(): Buffer {
  const w = 8;
  const h = 8;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0xc8)]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const PNG = makePng();

interface Card {
  id: string;
  title: string;
  catalogId: string;
  related_items_group?: string | null;
}

async function firstItemWithVariants(request: APIRequestContext): Promise<Card> {
  const res = await request.get('/api/catalog-search/items?limit=120&with_facets=false');
  expect(res.ok()).toBeTruthy();
  const data = (await res.json()) as { items: Array<Record<string, string | null>> };
  for (const raw of data.items) {
    if (!raw.related_items_group) continue;
    const v = await request.get(`/api/catalog-items/${raw.id}/variants`);
    const list = (await v.json()) as unknown[];
    if (list.length > 1) {
      return { id: raw.id as string, title: raw.title as string, catalogId: raw.catalog_id as string };
    }
  }
  throw new Error('no item with variants found in the first 120 results');
}

async function gridCount(page: Page): Promise<number> {
  await expect(page.getByRole('status').filter({ hasText: /\d/ }).first()).toBeVisible();
  return page.getByRole('list', { name: /resultados|results/i }).locator('> li').count();
}

test.describe('Catalog search (global)', () => {
  test('shows a photo grid across all catalogs with facet filters', async ({ page }) => {
    await page.goto('/catalogs');
    await expect(page.getByRole('heading', { name: /cat[aá]logos|catalogs/i, level: 1 })).toBeVisible();
    expect(await gridCount(page)).toBeGreaterThan(0);
    await expect(page.getByRole('list', { name: /resultados|results/i }).locator('img').first()).toBeVisible();
    await expect(page.getByTestId('facet-kind')).toBeVisible();
    await expect(page.getByTestId('facet-brand')).toBeVisible();
    await expect(page.getByRole('slider').first()).toBeVisible();
  });

  test('text search narrows results and is kept in the URL', async ({ page }) => {
    await page.goto('/catalogs');
    const before = await page.getByRole('status').filter({ hasText: /\d/ }).first().innerText();
    await page.getByRole('searchbox').fill('mario');
    await expect(page).toHaveURL(/q=mario/);
    await expect(page.getByRole('status').filter({ hasText: /\d/ }).first()).not.toHaveText(before);
    const titles = await page.getByRole('list', { name: /resultados|results/i }).locator('li a span').first().innerText();
    expect(titles.toLowerCase()).toContain('mario');
  });

  test('kind filter limits results and adapts region/country facets', async ({ page }) => {
    await page.goto('/catalogs');
    const kind = page.getByTestId('facet-kind');
    await kind.getByRole('checkbox').first().check();
    await expect(page).toHaveURL(/kind=/);
    await expect(page.getByTestId('facet-region').or(page.getByTestId('facet-country')).first()).toBeVisible();
  });

  test('year slider filters by release year', async ({ page }) => {
    await page.goto('/catalogs');
    const from = page.getByRole('slider').first();
    await from.focus();
    for (let i = 0; i < 5; i += 1) await from.press('ArrowRight');
    await expect(page).toHaveURL(/ymin=/);
  });
});

test.describe('Navigation back to the list', () => {
  test('item page has a breadcrumb and back restores search and filters', async ({ page }) => {
    await page.goto('/catalogs?q=a&sort=year_desc');
    const grid = page.getByRole('list', { name: /resultados|results/i });
    await expect(grid.locator('li').first()).toBeVisible();
    await grid.locator('li a').first().click();
    await expect(page).toHaveURL(/\/catalogs\/[^/]+\/items\/[^/]+/);
    const crumbs = page.getByRole('navigation', { name: /migas|breadcrumb|ruta/i });
    await expect(crumbs).toBeVisible();
    await expect(crumbs.getByRole('link').first()).toHaveAttribute('href', '/catalogs');
    await expect(crumbs.locator('[aria-current="page"]')).toBeVisible();

    await page.getByRole('button', { name: /volver a los resultados|back to results/i }).first().click();
    await expect(page).toHaveURL(/\/catalogs\?q=a&sort=year_desc/);
    await expect(grid.locator('li').first()).toBeVisible();
  });

  test('inside a catalog the filters are the catalog ones and pagination works', async ({ page, request }) => {
    const catalogs = (await (await request.get('/api/catalogs?limit=200')).json()) as Array<{
      id: string;
      total_items: number;
      platform?: string | null;
    }>;
    // Book catalogs have no platform/region facets: pick one that does.
    const big = catalogs.find((c) => c.total_items > 100 && c.platform);
    test.skip(!big, 'needs a catalog with more than one page');
    await page.goto(`/catalogs/${big!.id}`);
    await expect(page.getByTestId('facet-platform').or(page.getByTestId('facet-region')).first()).toBeVisible();
    await expect(page.getByTestId('facet-kind')).toHaveCount(0);
    await page.getByRole('button', { name: /siguiente|next/i }).click();
    await expect(page).toHaveURL(/page=2/);
  });
});

test.describe('Variants', () => {
  test('item page lists other editions and links to them', async ({ page, request }) => {
    const item = await firstItemWithVariants(request);
    await page.goto(`/catalogs/${item.catalogId}/items/${item.id}`);
    const section = page.getByRole('region', { name: /otras ediciones|other editions/i });
    await expect(section).toBeVisible();
    const link = section.getByRole('link').first();
    const href = await link.getAttribute('href');
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
  });
});

test.describe('Admin photo editor', () => {
  test('upload a photo from file, then remove it', async ({ page, request }) => {
    const res = await request.get('/api/catalog-search/items?limit=1&with_facets=false');
    const first = ((await res.json()) as { items: Array<{ id: string; catalog_id: string }> }).items[0]!;
    await page.goto(`/catalogs/${first.catalog_id}/items/${first.id}`);

    const input = page.getByLabel(/subir fotos|upload photos/i);
    await expect(input).toHaveAttribute('capture', 'environment');
    await expect(input).toHaveAttribute('multiple', '');
    const editor = page.getByRole('region', { name: /gestionar fotos|manage photos/i });
    const before = await editor.getByRole('listitem').count();

    await input.setInputFiles([{ name: 'one.png', mimeType: 'image/png', buffer: PNG }]);
    await expect(editor.getByText(/cambios guardados|changes saved/i)).toBeVisible();
    await expect(editor.getByRole('listitem')).toHaveCount(before + 1);

    // the new photo is the last one: remove it and the list is back to what it was
    await editor.getByRole('button', { name: /quitar|remove/i }).last().click();
    await expect(editor.getByRole('listitem')).toHaveCount(before);
  });
});
