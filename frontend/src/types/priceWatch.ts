export interface PriceWatch {
  id: string;
  wishlistItemId: string;
  url: string;
  domain: string;
  selectors: Record<string, unknown>;
  intervalMinutes: number;
  enabled: boolean;
  currencyHint: string | null;
  lastCheckedAt: string | null;
  lastStatus: "ok" | "error" | null;
  lastError: string | null;
  lastName: string | null;
  lastPrice: string | number | null;
  lastCurrency: string | null;
  lastInStock: boolean | null;
  createdAt: string;
  itemTitle: string | null;
  due: boolean;
  /** paused | pending (never read) | error | due | ok */
  scanState: ScanState;
  nextCheckAt: string | null;
  checkRequestedAt: string | null;
  source: string | null;
}

export type ScanState = "paused" | "pending" | "error" | "due" | "ok";

export interface ExtensionStatus {
  lastSeenAt: string | null;
  /** Minutes since the extension last called the API (computed by the server). */
  ageMinutes: number | null;
  cycleMinutes: number;
}

export type DailyStatus = "first" | "changed" | "unchanged" | "no_reading" | "error";

export interface PriceDailyEntry {
  day: string;
  status: DailyStatus;
  price: string | number | null;
  currency: string | null;
  priceUsd: string | number | null;
  priceArs: string | number | null;
  inStock: boolean | null;
  readsCount: number;
  lastReadAt: string | null;
  error: string | null;
}

export interface PriceObservation {
  id: string;
  watchId: string;
  observedAt: string;
  ok: boolean;
  error: string | null;
  nameText: string | null;
  priceText: string | null;
  stockText: string | null;
  price: string | number | null;
  currency: string | null;
  inStock: boolean | null;
  priceUsd: string | number | null;
  priceArs: string | number | null;
  extraPrices?: Record<string, number | null> | null;
  fxRate: string | number | null;
  fxType: string | null;
}

export type MoveVerdict =
  | "insufficient_data"
  | "unknown"
  | "flat"
  | "real_up"
  | "real_down"
  | "fx_driven_up"
  | "fx_driven_down"
  | "mixed";

export interface PriceWatchAnalysis {
  points: number;
  verdict: MoveVerdict;
  pctUsd?: number | null;
  pctArs?: number | null;
  first?: { usd: number; ars: number };
  last?: { usd: number; ars: number };
  minUsd?: number;
  maxUsd?: number;
}
