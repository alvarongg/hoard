import { expect, test, type APIRequestContext } from '@playwright/test';

/**
 * Stage 2/3: simple/advanced add, parts and conditions, owned photos tagged by part,
 * one copy in several collections (wishlist), and the "Incompleto" / "A mejorar" badges.
 * Every test creates its own uniquely named collections.
 */

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPYuHEjHDEMLQkAcMCKSeAdZ5oAAAAASUVORK5CYII=',
  'base64',
);

const created: string[] = [];

test.afterEach(async ({ request }) => {
  // Leave no collections behind (the lists are capped and other specs read them).
  for (const id of created.splice(0)) await request.delete(`/api/collections/${id}`);
});

let counter = 0;
const uniq = (label: string) => `${label} ${Date.now()}-${counter++}`;

async function makeCollection(request: APIRequestContext, name: string): Promise<string> {
  const res = await request.post('/api/collections', {
    data: { name, collection_type: 'multi_category' },
  });
  expect(res.status()).toBe(201);
  const id = ((await res.json()) as { id: string }).id;
  created.push(id);
  return id;
}

async function pickCatalogItem(request: APIRequestContext, index = 0): Promise<{ id: string; title: string }> {
  const res = await request.get('/api/catalog-search/items?kind=videogame&limit=12&with_facets=false');
  expect(res.ok()).toBeTruthy();
  const data = (await res.json()) as { items: Array<{ id: string; title: string }> };
  expect(data.items.length).toBeGreaterThan(index);
  return data.items[index] as { id: string; title: string };
}

async function addItem(
  request: APIRequestContext,
  collectionId: string,
  catalogItemId: string,
  extra: Record<string, unknown> = {},
): Promise<{ id: string }> {
  const res = await request.post(`/api/collections/${collectionId}/items`, {
    data: { catalog_item_id: catalogItemId, condition: 'good', ...extra },
  });
  expect(res.status()).toBe(201);
  return (await res.json()) as { id: string };
}

test('simple add: search the catalog, pick, short form, item appears', async ({ page, request }) => {
  const collectionId = await makeCollection(request, uniq('E2E simple'));
  await page.goto(`/collections/${collectionId}`);
  await page.getByRole('button', { name: /add item|agregar/i }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: /^(pick|elegir) /i }).first()).toBeVisible();
  await dialog.getByRole('button', { name: /^(pick|elegir) /i }).first().click();

  // Simple mode never shows per-part conditions.
  await expect(dialog.getByLabel(/^(condition|condición)$/i)).toBeVisible();
  await expect(dialog.getByLabel(/purchase source|fuente de compra/i)).toBeVisible();
  // The parts list is collapsed behind "Elegir partes" (one click opens it).
  await expect(dialog.getByTestId('parts-picker')).not.toHaveAttribute('open', '');
  await expect(dialog.getByLabel(/condición de|condition of/i).first()).toBeHidden();

  await dialog.getByLabel(/^(authenticity|autenticidad)$/i).selectOption('repro');
  await dialog.getByLabel(/^(price|precio)$/i).fill('12.5');
  await dialog.getByLabel(/purchase source|fuente de compra/i).selectOption('fixed:mercadolibre');
  await dialog.getByRole('button', { name: /add to collection|agregar a la colección/i }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  const list = await request.get(`/api/collections/${collectionId}/items`);
  const items = (await list.json()) as Array<Record<string, unknown>>;
  expect(items).toHaveLength(1);
  expect(items[0]?.authenticity).toBe('repro');
  expect(items[0]?.supplier_name).toBe('Mercado Libre');
  await expect(page.locator('article[aria-labelledby^="item-"]')).toHaveCount(1);
});

test('advanced parts: presence and condition per part, summary updates', async ({ page, request }) => {
  const collectionId = await makeCollection(request, uniq('E2E parts'));
  const card = await pickCatalogItem(request);
  const item = await addItem(request, collectionId, card.id, {
    parts: [{ key: 'cartridge', is_present: true }],
  });
  await page.goto(`/collections/${collectionId}/items/${item.id}`);

  await expect(page.getByRole('navigation', { name: /breadcrumb|migas/i })).toContainText(/collections|colecciones/i);
  const box = page.locator('#part-box-cond');
  await expect(box).toBeDisabled();
  await page.getByLabel(/^(box|caja)$/i).check();
  await box.selectOption('good');
  await page.getByLabel(/^(manual)$/i).check();
  await page.getByRole('button', { name: /save parts|guardar partes/i }).click();
  await expect(page.getByRole('status').filter({ hasText: /parts saved|partes guardadas/i })).toBeVisible();

  const res = await request.get(`/api/items/${item.id}/parts`);
  const body = (await res.json()) as { summary: { code: string }; parts: Array<{ key: string; condition: string | null }> };
  expect(body.summary.code).toBe('cib');
  expect(body.parts.find((p) => p.key === 'box')?.condition).toBe('good');
});

test('photos: upload several, tag by part, primary, grouped by part', async ({ page, request }) => {
  const collectionId = await makeCollection(request, uniq('E2E photos'));
  const card = await pickCatalogItem(request, 1);
  const item = await addItem(request, collectionId, card.id);
  await page.goto(`/collections/${collectionId}/items/${item.id}`);

  const input = page.locator('#item-photo-upload');
  await expect(input).toHaveAttribute('capture', 'environment');
  await page.locator('#photo-tag').selectOption('box');
  await input.setInputFiles([
    { name: 'front.png', mimeType: 'image/png', buffer: PNG },
    { name: 'side.png', mimeType: 'image/png', buffer: PNG },
  ]);
  await expect(page.getByRole('img', { name: /front\.png|side\.png/ })).toHaveCount(2);
  await expect(page.getByRole('heading', { level: 3, name: /^(box|caja)$/i })).toBeVisible();

  // Re-tag the second photo as general, then make it the primary one.
  const second = page.getByLabel(/side\.png/i);
  await second.selectOption('');
  await expect(page.getByRole('heading', { level: 3, name: /^(general)$/i })).toBeVisible();
  await page.getByRole('button', { name: /(make primary|hacer principal) 2/i }).click();

  const imgs = (await (await request.get(`/api/items/${item.id}/images`)).json()) as Array<{
    component_key: string | null;
    is_primary: boolean;
  }>;
  expect(imgs).toHaveLength(2);
  expect(imgs.filter((i) => i.component_key === null)).toHaveLength(1);
  expect(imgs.filter((i) => i.is_primary)).toHaveLength(1);
});

test('wishlist: owned copy joins a second collection in one click and the wishlist entry is acquired', async ({
  page,
  request,
}) => {
  const card = await pickCatalogItem(request, 2);
  const stale = await request.get('/api/wishlist?include_acquired=true&limit=500');
  for (const w of (await stale.json()) as Array<{ id: string; catalog_item_id: string }>) {
    if (w.catalog_item_id === card.id) await request.delete(`/api/wishlist/${w.id}`);
  }
  const a = await makeCollection(request, uniq('E2E own A'));
  const b = await makeCollection(request, uniq('E2E own B'));
  const copy = await addItem(request, a, card.id);
  const wish = await request.post('/api/wishlist', { data: { collection_id: b, catalog_item_id: card.id } });
  expect(wish.status()).toBe(201);
  const wishId = ((await wish.json()) as { id: string }).id;

  await page.goto('/wishlist');
  const add = page.locator(`article[aria-labelledby="wishlist-item-${wishId}"]`).getByRole('button', { name: /add that copy to this collection|agregar esa copia a esta colección/i });
  await expect(add).toBeVisible();
  await add.click();
  // Acquired entries leave the default wishlist view.
  await expect(add).toHaveCount(0);
  const done = (await (await request.get('/api/wishlist?include_acquired=true&limit=500')).json()) as Array<{
    collection_id: string;
    is_acquired: boolean;
    acquired_collection_item_id: string | null;
  }>;
  expect(done.find((w) => w.collection_id === b)?.is_acquired).toBe(true);

  const inB = (await (await request.get(`/api/collections/${b}/items`)).json()) as Array<{ id: string; collection_ids: string[] }>;
  // Other copies of the same item may exist from earlier runs: any owned copy is valid.
  expect(inB).toHaveLength(1);
  expect(done.find((w) => w.collection_id === b)?.acquired_collection_item_id).toBe(inB[0]?.id);
  expect(copy.id).toBeTruthy();
  expect(inB[0]?.collection_ids).toContain(b);

  await page.goto(`/collections/${b}`);
  await expect(page.getByText(/acquired from wishlist|adquirido desde wishlist/i).first()).toBeVisible();
});

test('goals: "Incompleto" and "A mejorar" badges show together and filter the collection', async ({
  page,
  request,
}) => {
  const collectionId = await makeCollection(request, uniq('E2E goals'));
  const card = await pickCatalogItem(request, 3);
  const item = await addItem(request, collectionId, card.id, {
    parts: [{ key: 'cartridge', is_present: true }],
  });
  await addItem(request, collectionId, (await pickCatalogItem(request, 4)).id);

  await page.goto(`/collections/${collectionId}/items/${item.id}`);
  await page.getByLabel(/mark as incomplete|marcar como incompleto/i).check();
  await page.getByLabel(/mark as to improve|marcar como a mejorar/i).check();
  await page.getByLabel(/improve (box|caja)|mejorar (box|caja)/i).check();
  await page.getByRole('button', { name: /^(save|guardar)$/i }).click();
  await expect(page.getByTestId('badge-incomplete')).toContainText(/incomplete|incompleto/i);
  await expect(page.getByTestId('badge-improve')).toContainText(/improve|mejorar/i);

  await page.goto(`/collections/${collectionId}`);
  await expect(page.locator('article[aria-labelledby^="item-"]')).toHaveCount(2);
  await page.getByLabel(/^(incomplete|incompleto)$/i).check();
  await expect(page.locator('article[aria-labelledby^="item-"]')).toHaveCount(1);
  await expect(page.getByTestId('badge-incomplete')).toBeVisible();
  await expect(page.getByTestId('badge-improve')).toBeVisible();
});
