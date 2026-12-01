import type { ExternalLink } from "./catalogSearch";

export type GlobalPriceState = "none" | "pending" | "verifying" | "error" | "ok";

/** PriceCharting price keys (the API camel-cases them: box_only -> boxOnly). */
export const GLOBAL_PRICE_KEYS = ["loose", "cib", "new", "graded", "boxOnly", "manualOnly"] as const;
export type GlobalPriceKey = (typeof GLOBAL_PRICE_KEYS)[number];

export interface GlobalPriceHistoryPoint {
  date: string;
  /** loose | cib | new | graded | box_only | manual_only (values are not key-converted). */
  condition: string;
  price: number;
  /** True when the reading belongs to a page the user later replaced. */
  previousUrl?: boolean;
}

export type PriceChartingTargetKind = "catalog" | "wishlist" | "collection";
export type PriceChartingOrigin = "collection" | "wishlist" | "catalog_manual" | "catalog";

/** Effective PriceCharting page of a catalog / wishlist / collection item. */
export interface PriceChartingTarget {
  kind: PriceChartingTargetKind;
  targetId: string;
  /** URL saved at this level (null when inherited). */
  ownUrl: string | null;
  /** URL that applies when this level is reset. */
  catalogUrl: string | null;
  url: string | null;
  origin: PriceChartingOrigin | null;
  searchUrl: string;
  /** Product name the extension read on the page, to confirm it is the right one. */
  pageName: string | null;
  nameMismatch: boolean;
  state: GlobalPriceState;
}

export interface GlobalPrice {
  catalogItemId: string;
  link: ExternalLink | null;
  searchUrl: string;
  url?: string | null;
  origin?: PriceChartingOrigin | null;
  pageName?: string | null;
  nameMismatch?: boolean;
  urlChangedAt?: string | null;
  inWishlist: boolean;
  watchId: string | null;
  watchEnabled: boolean;
  state: GlobalPriceState;
  error: string | null;
  lastCheckedAt: string | null;
  latest: {
    observedAt: string;
    prices: Partial<Record<GlobalPriceKey, number | null>>;
    usdToArs: number | null;
  } | null;
  history: GlobalPriceHistoryPoint[];
}
