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
}

export interface GlobalPrice {
  catalogItemId: string;
  link: ExternalLink | null;
  searchUrl: string;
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
