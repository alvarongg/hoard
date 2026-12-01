export interface GapsCatalog {
  catalogId: string;
  name: string;
  kind: string | null;
  platform: string | null;
  total: number;
  owned: number;
  missing: number;
  percent: number;
  estimatedCostUsd: number;
  pricedMissing: number;
  wishlisted: number;
}

export interface GapsTotals {
  total: number;
  owned: number;
  missing: number;
  percent: number;
  estimatedCostUsd: number;
}

export interface GapsOverview {
  collectionId: string;
  catalogs: GapsCatalog[];
  totals: GapsTotals;
}

export interface MissingItem {
  id: string;
  title: string;
  region: string | null;
  releaseYear: number | null;
  coverUrl: string | null;
  coverFallbackUrl?: string | null;
  priceUsd: number | null;
  inWishlist: boolean;
  wishlistItemId: string | null;
  priority: number | null;
}

export interface MissingPage {
  items: MissingItem[];
  total: number;
  skip: number;
  limit: number;
  estimatedCostUsd: number;
}

export type MissingSort = "title" | "price_asc" | "price_desc" | "year" | "priority";
