import type { Dashboard, SearchResult } from "../types/dashboard";

export function dashboardFixture(): Dashboard {
  return {
    generatedAt: "2026-12-01T10:00:00",
    summary: {
      itemsOwned: 3,
      collectionsCount: 2,
      paidUsd: 70,
      paidArs: 70000,
      valueUsd: 110,
      valueArs: 110000,
      gainPct: 57.1,
      paidUnknown: 1,
      valueSources: { pricecharting: 1, paid: 1, none: 1 },
      fxRate: 1000,
      collections: [
        { id: "c1", name: "Game Boy", items: 1, goal: 4, completionPct: 25, paidUsd: 50, valueUsd: 90 },
        { id: "c2", name: "NES", items: 2, goal: null, completionPct: null, paidUsd: 20, valueUsd: 20 },
      ],
    },
    wishlist: {
      count: 2,
      budgetUsd: 115,
      underTargetCount: 1,
      underTarget: [
        {
          id: "w1", title: "Metroid II", maxPrice: 85, maxCurrency: "USD", maxUsd: 85,
          watchId: "k1", shop: "shop.test", url: "https://shop.test/m", price: 80, currency: "USD",
          priceUsd: 80, inStock: true, observedAt: "2026-12-01T09:00:00",
        },
      ],
      closest: [],
      recent: [{ id: "w1", title: "Metroid II", createdAt: "2026-11-20T00:00:00" }],
      ownedOtherEdition: [{ id: "w2", title: "Super Mario Bros" }],
      ownedOtherEditionCount: 1,
    },
    scans: {
      latest: [
        {
          observationId: "o1", watchId: "k1", title: "Metroid II", shop: "shop.test", source: null,
          at: "2026-12-01T09:00:00", ok: true, price: 80, currency: "USD", inStock: true,
          stockChange: "in_stock", previousPrice: 85, error: null,
        },
      ],
      errors: [
        { watchId: "k2", title: "Super Mario Bros", shop: "other.test", error: "Hay que iniciar sesión",
          at: "2026-12-01T08:00:00", needsAttention: true },
      ],
      nextCheck: { watchId: "k1", title: "Metroid II", shop: "shop.test", dueAt: "2026-12-01T15:00:00" },
    },
    movers: {
      "7": {
        days: 7,
        wishlist: { drops: [], rises: [] },
        owned: { drops: [], rises: [] },
      },
      "30": {
        days: 30,
        wishlist: {
          drops: [
            { id: "w1", title: "Metroid II", shop: "shop.test", fromUsd: 100, toUsd: 80, pctUsd: -20,
              pctArs: -20, verdict: "real_down", spark: [100, 90, 85, 80] },
          ],
          rises: [],
        },
        owned: {
          drops: [],
          rises: [
            { id: "i1", collectionId: "c1", title: "Tetris", copies: 1, fromUsd: 60, toUsd: 90, pctUsd: 50,
              pctArs: 50, verdict: "real_up", spark: [60, 90] },
          ],
        },
      },
      "90": { days: 90, wishlist: { drops: [], rises: [] }, owned: { drops: [], rises: [] } },
    },
    alerts: {
      count: 1,
      items: [
        { key: "under_target:k1:80.00", kind: "under_target", title: "Metroid II", wishlistItemId: "w1",
          shop: "shop.test", price: 80, currency: "USD", target: 85, targetCurrency: "USD",
          at: "2026-12-01T09:00:00" },
      ],
    },
    activity: [
      { kind: "added", title: "Tetris", itemId: "i1", collectionId: "c1", at: "2026-11-30T10:00:00" },
    ],
    valueHistory: {
      points: [
        { date: "2026-10-01", paidUsd: 50, valueUsd: 60, paidArs: 50000, valueArs: 60000 },
        { date: "2026-12-01", paidUsd: 70, valueUsd: 110, paidArs: 70000, valueArs: 110000 },
      ],
    },
    quality: {
      noPhotoCount: 2,
      noPhoto: [{ id: "i2", title: "Super Mario Bros", collectionId: "c2" }],
      editedCatalogCount: 0,
      editedCatalog: [],
      unverifiedCount: 1,
      unverified: [{ id: "x1", title: "Some console", catalogId: "cat1", catalogName: "Consoles" }],
    },
  };
}

export function searchFixture(): SearchResult {
  return {
    items: [
      {
        id: "i1", collectionId: "c1", collections: [{ id: "c1", name: "Game Boy" }],
        title: "Tetris", edition: "Black label", catalogId: "cat", catalogName: "Game Boy", kind: "videogame",
        platform: "GB", region: "NTSC-U", country: null, year: 1989, condition: "good", partsCode: "cib",
        authenticity: "original", toComplete: false, toImprove: true, source: "Mercado Libre", tags: [],
        acquiredAt: "2026-10-01", purchasePrice: 50, purchaseCurrency: "USD", paidUsd: 50, valueUsd: 90,
        valueSource: "pricecharting", changePct: 80, photoPath: null, coverImageUrl: null,
        createdAt: "2026-10-01T00:00:00",
      },
    ],
    total: 1,
    page: 1,
    pageSize: 24,
    pages: 1,
    sort: "recent",
    facets: {
      collection: [{ value: "c1", label: "Game Boy", count: 1 }],
      kind: [{ value: "videogame", count: 1 }],
      platform: [{ value: "GB", count: 1 }],
      region: [{ value: "NTSC-U", count: 1 }],
      condition: [{ value: "good", count: 1 }],
      parts: [{ value: "cib", count: 1 }],
      authenticity: [{ value: "original", count: 1 }],
      source: [{ value: "Mercado Libre", count: 1 }],
    },
  };
}
