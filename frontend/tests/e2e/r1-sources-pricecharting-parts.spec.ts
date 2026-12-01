import { expect, test, type APIRequestContext } from '@playwright/test';

/**
 * R1: sources on catalog/item pages, PriceCharting watch life cycle for wishlisted
 * items, and editable parts (admin edits the item, then adds it choosing each part).
 * Every test imports its own uniquely named catalog and removes it afterwards.
 */

const stamp = `${Date.now()}`;
let counter = 0;
const uniq = (label: string) => `${label} ${stamp}-${counter++}`;

const catalogs: string[] = [];
const collections: string[] = [];

test.afterEach(async ({ request }) => {
  for (const id of collections.splice(0)) await request.delete(`/api/collections/${id}`);
  for (const id of catalogs.splice(0)) await request.delete(`/api/catalogs/${id}`);
});

async function importCatalog(
  request: APIRequestContext,
  name: string,
  title: string,
): Promise<{ catalogId: string; itemId: string }> {
  const envelope = {
    schema_version: '2.0',
    entity_type: 'catalog',
    catalog: {
      id: `e2e-r1-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name,
      version: '1.0.0',
      kind: 'videogame',
      brand: 'Nintendo',
      platform: 'Game Boy',
      media: 'cartridge',
      sources: [
        { name: 'E2E No-Intro DAT', url: 'https://example.test/e2e-dat', kind: 'data' },
        { name: 'E2E thumbnails', url: 'https://example.test/e2e-thumbs', kind: 'image' },
      ],
      target_sub_category: { category: 'Videojuegos', sub_category: 'Game Boy' },
    },
    items: [
      {
        external_id: `e2e:${name}`,
        title,
        region: 'NA',
        sources: [
          { name: 'E2E Wikipedia list', url: 'https://example.test/e2e-wiki', kind: 'data' },
          { name: 'E2E genre metadata', url: 'https://example.test/e2e-meta', kind: 'metadata' },
        ],
        external_links: [
          { site: 'pricecharting', url: 'https://www.pricecharting.com/game/gameboy/e2e-r1', verified: false },
        ],
      },
    ],
  };
  const res = await request.post('/api/catalog-import/execute', {
    multipart: {
      file: { name: 'e2e.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(envelope)) },
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  const list = await request.get(`/api/catalog-search/items?q=${encodeURIComponent(title)}&with_facets=false`);
  const found = (await list.json()) as { items: Array<{ id: string; catalogId?: string; catalog_id?: string }> };
  const hit = found.items[0];
  expect(hit).toBeTruthy();
  const catalogId = (hit?.catalog_id ?? hit?.catalogId) as string;
  catalogs.push(catalogId);
  return { catalogId, itemId: hit?.id as string };
}

async function makeCollection(request: APIRequestContext, name: string): Promise<string> {
  const res = await request.post('/api/collections', { data: { name, collection_type: 'multi_category' } });
  expect(res.status()).toBe(201);
  const id = ((await res.json()) as { id: string }).id;
  collections.push(id);
  return id;
}

test('sources are visible on the catalog page and the item page', async ({ page, request }) => {
  const title = uniq('E2E Fuentes');
  const { catalogId, itemId } = await importCatalog(request, uniq('E2E R1 catalog'), title);

  await page.goto(`/catalogs/${catalogId}`);
  const catSources = page.getByTestId('catalog-sources');
  await expect(catSources).toBeVisible();
  const first = catSources.getByRole('link', { name: 'E2E No-Intro DAT' });
  await expect(first).toHaveAttribute('target', '_blank');
  await expect(first).toHaveAttribute('rel', /noopener/);

  await page.goto(`/catalogs/${catalogId}/items/${itemId}`);
  const itemSources = page.getByTestId('item-sources');
  await expect(itemSources.getByRole('link', { name: 'E2E Wikipedia list' })).toHaveAttribute('target', '_blank');
  await expect(itemSources.getByRole('link', { name: 'E2E genre metadata' })).toBeVisible();
  await expect(page.getByTestId('no-photo-hint')).toBeVisible();
});

test('wishlisting creates the PriceCharting watch, the card says pending, removing disables it', async ({
  page,
  request,
}) => {
  const { itemId } = await importCatalog(request, uniq('E2E R1 price'), uniq('E2E Precio'));
  const collectionId = await makeCollection(request, uniq('E2E wl'));

  // Not wishlisted yet: only the link, nothing tracked.
  const before = (await (await request.get(`/api/catalog-items/${itemId}/global-price`)).json()) as {
    state: string;
    in_wishlist: boolean;
  };
  expect(before.in_wishlist).toBe(false);
  expect(before.state).toBe('none');

  const wl = await request.post('/api/wishlist', { data: { collection_id: collectionId, catalog_item_id: itemId } });
  expect(wl.status()).toBe(201);
  const wishlistId = ((await wl.json()) as { id: string }).id;

  const watches = (await (await request.get(`/api/price-watches?wishlist_item_id=${wishlistId}`)).json()) as Array<{
    source: string;
    enabled: boolean;
    interval_minutes: number;
    url: string;
    selectors: { adapter?: string };
  }>;
  expect(watches).toHaveLength(1);
  expect(watches[0]).toMatchObject({ source: 'pricecharting', enabled: true, interval_minutes: 1440 });
  expect(watches[0]?.selectors.adapter).toBe('pricecharting');
  expect(watches[0]?.url).toContain('pricecharting.com/game/gameboy/e2e-r1');

  await page.goto(`/wishlist/${wishlistId}`);
  const card = page.getByTestId('global-price');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-state', 'pending');
  await expect(page.getByTestId('global-price-state')).toBeVisible();

  // Deactivating keeps the watch for history but disables it; re-adding enables it again.
  await request.put(`/api/wishlist/${wishlistId}`, { data: { is_active: false } });
  let after = (await (await request.get(`/api/price-watches?wishlist_item_id=${wishlistId}`)).json()) as Array<{
    enabled: boolean;
  }>;
  expect(after.every((w) => !w.enabled)).toBe(true);
  await request.put(`/api/wishlist/${wishlistId}`, { data: { is_active: true } });
  after = (await (await request.get(`/api/price-watches?wishlist_item_id=${wishlistId}`)).json()) as Array<{
    enabled: boolean;
  }>;
  expect(after).toHaveLength(1);
  expect(after[0]?.enabled).toBe(true);

  // Removing the entry leaves no enabled watch.
  expect((await request.delete(`/api/wishlist/${wishlistId}`)).status()).toBe(204);
  const gone = (await (await request.get(`/api/price-watches?wishlist_item_id=${wishlistId}`)).json()) as Array<{
    enabled: boolean;
  }>;
  expect(gone.filter((w) => w.enabled)).toHaveLength(0);
  const afterCard = (await (await request.get(`/api/catalog-items/${itemId}/global-price`)).json()) as {
    in_wishlist: boolean;
  };
  expect(afterCard.in_wishlist).toBe(false);
});

test('admin adds "Garantía" to the item, then adds it choosing each part with its state', async ({
  page,
  request,
}) => {
  const title = uniq('E2E Partes');
  const { catalogId, itemId } = await importCatalog(request, uniq('E2E R1 parts'), title);
  const collectionId = await makeCollection(request, uniq('E2E partes col'));

  // 1) Admin parts editor on the catalog item page.
  await page.goto(`/catalogs/${catalogId}/items/${itemId}`);
  const editor = page.getByTestId('item-parts-editor');
  await expect(editor).toBeVisible();
  await expect(editor.getByTestId('part-row-box')).toBeVisible();
  await editor.getByLabel(/add a part from the library|agregar parte de la biblioteca/i).fill('Garant');
  await editor.getByLabel(/add a part from the library|agregar parte de la biblioteca/i).fill('Garantía');
  await editor.getByRole('button', { name: /^(add|agregar)$/i }).click();
  await expect(editor.getByTestId('part-row-warranty_card')).toBeVisible();
  await editor.getByRole('button', { name: /save parts|guardar partes/i }).click();
  await expect(editor.getByRole('status').filter({ hasText: /parts saved|partes guardadas/i })).toBeVisible();

  const eff = (await (await request.get(`/api/catalog-items/${itemId}/components`)).json()) as {
    source: string;
    components: Array<{ key: string }>;
  };
  expect(eff.source).toBe('item');
  expect(eff.components.map((c) => c.key)).toContain('warranty_card');

  // 2) Add it to a collection from the dialog: box good, manual absent, garantía fair.
  await page.goto(`/collections/${collectionId}`);
  await page.getByRole('button', { name: /add item|agregar/i }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox').or(dialog.getByRole('textbox').first()).first().fill(title);
  await dialog.getByRole('button', { name: /^(pick|elegir) /i }).first().click();

  await dialog.getByTestId('parts-picker').locator('summary').click();
  await expect(dialog.getByTestId('parts-picker')).toHaveAttribute('open', '');
  const nameOf = (re: RegExp) => dialog.getByLabel(re, { exact: false });
  await expect(nameOf(/^(box|caja)$/i)).toBeChecked();
  await nameOf(/^(manual)$/i).uncheck();
  await nameOf(/^(warranty card|garantía|tarjeta de registro)/i).first().check();
  await dialog.locator('#part-warranty_card-cond').selectOption('fair');
  await dialog.locator('#part-box-cond').selectOption('good');
  await dialog.getByRole('button', { name: /add to collection|agregar a la colección/i }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // 3) The copy shows exactly those parts.
  const items = (await (await request.get(`/api/collections/${collectionId}/items`)).json()) as Array<{ id: string }>;
  expect(items).toHaveLength(1);
  const parts = (await (await request.get(`/api/items/${items[0]?.id}/parts`)).json()) as {
    parts: Array<{ key: string; is_present: boolean; condition: string | null }>;
  };
  const by = Object.fromEntries(parts.parts.map((p) => [p.key, p]));
  expect(by.box).toMatchObject({ is_present: true, condition: 'good' });
  expect(by.manual?.is_present).toBe(false);
  expect(by.warranty_card).toMatchObject({ is_present: true, condition: 'fair' });

  await page.goto(`/collections/${collectionId}/items/${items[0]?.id}`);
  await expect(page.locator('#part-warranty_card-cond')).toHaveValue('fair');
});
