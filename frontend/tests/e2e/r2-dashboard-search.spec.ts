import { expect, test, type APIRequestContext } from '@playwright/test';

/**
 * R2: home dashboard (all widgets, price movers) and the owned-items search.
 * Every test creates uniquely named data and removes it afterwards.
 */

let counter = 0;
const uniq = (label: string) => `${label} ${Date.now()}-${counter++}`;

const collections: string[] = [];

test.afterEach(async ({ request }) => {
  for (const id of collections.splice(0)) await request.delete(`/api/collections/${id}`);
});

async function makeCollection(request: APIRequestContext, name: string): Promise<string> {
  const res = await request.post('/api/collections', { data: { name, collection_type: 'multi_category' } });
  expect(res.status()).toBe(201);
  const id = ((await res.json()) as { id: string }).id;
  collections.push(id);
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
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: string };
}

const WIDGETS = ['summary', 'wishlist', 'scans', 'movers', 'alerts', 'activity', 'value-history', 'quality'];

test('home renders every dashboard widget with a ver-todo link', async ({ page }) => {
  await page.goto('/');
  for (const key of WIDGETS) {
    const widget = page.getByTestId(`widget-${key}`);
    await expect(widget, key).toBeVisible();
    await expect(widget.getByRole('link', { name: /see all|ver todo/i }), key).toHaveAttribute(
      'href',
      `/dashboard/${key}`,
    );
  }
  await page.getByTestId('widget-movers').getByRole('link', { name: /see all|ver todo/i }).click();
  await expect(page).toHaveURL(/\/dashboard\/movers$/);
  await expect(page.getByTestId('widget-movers')).toBeVisible();
});

test('seeded price series shows the exact % in USD and ARS and the verdict', async ({ page, request }) => {
  const collectionId = await makeCollection(request, uniq('E2E movers'));
  const item = await pickCatalogItem(request, 2);
  const wl = await request.post('/api/wishlist', {
    data: { collection_id: collectionId, catalog_item_id: item.id, max_price: 90, currency: 'USD' },
  });
  expect(wl.status(), await wl.text()).toBe(201);
  const wishlistId = ((await wl.json()) as { id: string }).id;
  const watch = await request.post('/api/extension/watches', {
    data: {
      wishlist_item_id: wishlistId,
      url: `https://e2e-shop.test/${Date.now()}`,
      selectors: { price: { css: '.price' }, name: { css: 'h1' } },
      currency_hint: 'USD',
    },
  });
  expect(watch.status(), await watch.text()).toBe(201);
  const watchId = ((await watch.json()) as { id: string }).id;
  for (const price of ['100', '80']) {
    const obs = await request.post(`/api/extension/watches/${watchId}/observations`, {
      data: { name_text: item.title, price_text: `US$ ${price}`, stock_text: 'Disponible' },
    });
    expect(obs.status(), await obs.text()).toBe(201);
  }

  const movers = (await (await request.get('/api/dashboard/movers?days=30&limit=500')).json()) as {
    '30': { wishlist: { drops: Array<{ id: string; pct_usd: number; pct_ars: number; verdict: string }> } };
  };
  const mine = movers['30'].wishlist.drops.find((d) => d.id === wishlistId);
  expect(mine, 'seeded drop is listed').toBeTruthy();
  expect(mine?.pct_usd).toBeCloseTo(-20, 1);
  expect(mine?.pct_ars).toBeCloseTo(-20, 1);
  expect(mine?.verdict).toBe('real_down');

  await page.goto('/dashboard/movers');
  const row = page.getByTestId('widget-movers').getByRole('listitem').filter({ hasText: item.title }).first();
  await expect(row).toContainText('-20.0 %');

  // Under the max price (90) -> an alert exists and can be dismissed.
  const alerts = (await (await request.get('/api/dashboard/alerts')).json()) as {
    items: Array<{ key: string; kind: string; wishlist_item_id: string }>;
  };
  const alert = alerts.items.find((a) => a.kind === 'under_target' && a.wishlist_item_id === wishlistId);
  expect(alert, 'under-target alert').toBeTruthy();
  const dismiss = await request.post('/api/dashboard/alerts/dismiss', { data: { key: alert?.key } });
  expect(dismiss.status()).toBe(204);
  const after = (await (await request.get('/api/dashboard/alerts')).json()) as { items: Array<{ key: string }> };
  expect(after.items.some((a) => a.key === alert?.key)).toBe(false);
});

test('collection search: text, filters, URL state, add to another collection', async ({ page, request }) => {
  const a = await makeCollection(request, uniq('E2E buscar A'));
  const b = await makeCollection(request, uniq('E2E buscar B'));
  const first = await pickCatalogItem(request, 0);
  const second = await pickCatalogItem(request, 1);
  const marker = `zzmarker${Date.now()}`;
  const copy = await addItem(request, a, first.id, {
    notes: `${marker} caja`,
    condition: 'good',
    purchase_price: 40,
    purchase_currency: 'USD',
    to_improve: true,
  });
  await addItem(request, a, second.id, { notes: `${marker} suelto`, condition: 'poor', purchase_price: 10 });

  await page.goto(`/my-items?q=${marker}`);
  await expect(page.getByTestId('search-count')).toContainText('2');
  await expect(page.getByTestId('search-results').getByRole('listitem')).toHaveCount(2);

  // Condition facet narrows the result and the URL keeps the state.
  await page.getByRole('checkbox', { name: /Poor|Malo|Pobre/i }).first().check();
  await expect(page).toHaveURL(new RegExp(`q=${marker}.*condition=poor|condition=poor.*q=${marker}`));
  await expect(page.getByTestId('search-results').getByRole('listitem')).toHaveCount(1);

  // Reloading restores the same filtered view from the URL alone.
  await page.reload();
  await expect(page.getByTestId('search-results').getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: /clear|limpiar/i }).click();
  await expect(page.getByTestId('search-results').getByRole('listitem')).toHaveCount(2);

  // Range filter on what was paid (USD).
  await page.getByLabel(/paid from|pagado desde/i).fill('30');
  await expect(page.getByTestId('search-results').getByRole('listitem')).toHaveCount(1);
  await page.getByLabel(/paid from|pagado desde/i).fill('');

  // Header search box goes to the same page.
  await page.getByRole('searchbox', { name: /search my items|buscar en mis ítems/i }).fill(marker);
  await page.getByRole('searchbox', { name: /search my items|buscar en mis ítems/i }).press('Enter');
  await expect(page).toHaveURL(new RegExp(`/my-items\\?q=${marker}`));

  // Quick action: also keep the first copy in collection B.
  const card = page.getByRole('listitem').filter({ hasText: first.title }).first();
  await card.getByLabel(/target collection|colección de destino/i).selectOption(b);
  await card.getByRole('button', { name: /add .* to the chosen|agregar .* a la colección elegida/i }).click();
  await expect
    .poll(async () => {
      const res = await request.get(`/api/items/${copy.id}`);
      return ((await res.json()) as { collection_ids: string[] }).collection_ids.includes(b);
    })
    .toBe(true);
});

test('collection page embeds the same search scoped to that collection', async ({ page, request }) => {
  const a = await makeCollection(request, uniq('E2E scoped A'));
  const other = await makeCollection(request, uniq('E2E scoped B'));
  const first = await pickCatalogItem(request, 0);
  const second = await pickCatalogItem(request, 1);
  const marker = `zzscope${Date.now()}`;
  await addItem(request, a, first.id, { notes: marker });
  await addItem(request, other, second.id, { notes: marker });

  await page.goto(`/collections/${a}`);
  await page.getByText(/search and filter in this collection|buscar y filtrar en esta colección/i).click();
  await page.getByRole('searchbox', { name: /^(text|texto)$/i }).fill(marker);
  await expect(page.getByTestId('search-count')).toContainText('1');
});
