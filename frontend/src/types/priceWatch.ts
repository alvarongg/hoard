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
  /** How the last currency was decided. */
  lastCurrencySource?: CurrencySource | null;
  /** The currency is a guess (ambiguous symbol): shown as "assumed currency". */
  currencyAssumed?: boolean;
  lastInStock: boolean | null;
  createdAt: string;
  itemTitle: string | null;
  due: boolean;
  /** paused | pending (never read) | error | due | ok */
  scanState: ScanState;
  nextCheckAt: string | null;
  checkRequestedAt: string | null;
  source: string | null;
  lastStockStatus?: StockStatus | null;
  lastStockQuantity?: number | null;
  lastStockSource?: StockSource | null;
  lastStockReason?: string | null;
  label?: string | null;
  currencyOverride?: string | null;
  numberFormat?: NumberFormat;
  configVersion?: number;
  readingsValidFrom?: string | null;
  itemCondition?: ItemCondition | null;
  itemCompleteness?: ItemCompleteness | null;
  /** Guess read from the shop text; only a suggestion the user can accept. */
  conditionSuggestion?: ConditionSuggestion | null;
  /** Shop price vs PriceCharting (null for PriceCharting's own watch). */
  comparison?: WatchComparison | null;
}

/** State of the item as offered in one shop. */
export type ItemCondition = "sealed" | "used" | "graded";
export type ItemCompleteness = "complete" | "loose" | "box_only" | "manual_only";
export const ITEM_CONDITIONS: ItemCondition[] = ["sealed", "used", "graded"];
export const ITEM_COMPLETENESS: ItemCompleteness[] = ["complete", "loose", "box_only", "manual_only"];

export interface ConditionSuggestion {
  condition: ItemCondition;
  completeness: ItemCompleteness;
}

export type ComparisonStatus = "ok" | "no_condition" | "no_price" | "no_reference" | "no_fx" | "not_applicable";
export type ComparisonVerdict = "match" | "below" | "above";

export interface WatchComparison {
  status: ComparisonStatus;
  /** PriceCharting price key (new | cib | loose | graded | box_only | manual_only). */
  key: string | null;
  tolerancePct: number;
  referenceCurrency?: string;
  webPrice?: number;
  webCurrency?: string | null;
  currencyAssumed?: boolean;
  webPriceUsd?: number;
  referencePrice?: number;
  referenceDate?: string;
  referenceAgeDays?: number;
  referenceStale?: boolean;
  referenceUrl?: string | null;
  deltaUsd?: number;
  /** Relative to the reference: negative = below PriceCharting. */
  pct?: number | null;
  verdict?: ComparisonVerdict | null;
}

export type CurrencySource =
  | "override"
  | "symbol"
  | "jsonld"
  | "hint"
  | "setting"
  | "assumed"
  | "manual"
  | "structured"
  | "detected";

export type StockStatus = "in_stock" | "low" | "last_one" | "out_of_stock" | "preorder" | "unknown";
/** Where the stock reading came from (tag sent by the extension; "custom" = per-watch regex). */
export type StockSource = "sel" | "ld" | "inv" | "meta" | "attr" | "text" | "dom" | "custom";
export type NumberFormat = "auto" | "eu" | "us";

export interface FieldSelector {
  css?: string;
  xpath?: string;
  sample?: string;
  attr?: string | null;
  /** Fallback selector saved by the extension (position-based path). */
  css2?: string;
  /** The primary selector depends on positions and may break when the store changes. */
  fragile?: boolean;
}

export interface StockPattern {
  regex: string;
  status?: Exclude<StockStatus, "unknown">;
  group?: string | number;
}

export interface WatchSelectors {
  name?: FieldSelector;
  price?: FieldSelector;
  stock?: FieldSelector;
  stockPattern?: StockPattern;
  [key: string]: unknown;
}

/** Editable fields of a watch (all optional: only the ones that change are sent). */
export interface WatchEditPatch {
  url?: string;
  label?: string;
  intervalMinutes?: number;
  enabled?: boolean;
  /** "" clears the manual currency (automatic detection). */
  currencyOverride?: string;
  numberFormat?: NumberFormat;
  selectors?: WatchSelectors;
  /** "" clears the value. */
  itemCondition?: ItemCondition | "";
  itemCompleteness?: ItemCompleteness | "";
}

export interface WatchConfigVersion {
  version: number;
  config: Record<string, unknown>;
  changedFields: string[] | null;
  createdAt: string;
}

export interface ReadingPreviewRequest {
  priceText?: string;
  stockText?: string;
  currencyHint?: string | null;
  currencyOverride?: string;
  numberFormat: NumberFormat;
  stockPattern?: StockPattern;
}

export interface ReadingPreview {
  price: number | null;
  currency: string | null;
  currencySource: CurrencySource | null;
  currencyAssumed?: boolean;
  detectedCurrency: string | null;
  stock: {
    status: StockStatus;
    quantity: number | null;
    source: StockSource | null;
    reason: string | null;
    inStock: boolean | null;
  };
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
  stockStatus?: StockStatus | null;
  stockQuantity?: number | null;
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
  stockStatus?: StockStatus | null;
  stockQuantity?: number | null;
  stockSource?: StockSource | null;
  stockReason?: string | null;
  currencySource?: string | null;
  configVersion?: number | null;
  stale?: boolean;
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
  /** Currency of the series (readings in another currency are left out). */
  currency?: string | null;
  excludedOtherCurrency?: number;
  /** Why no verdict: no_currency | no_fx_rate | few_readings. */
  reason?: "no_currency" | "no_fx_rate" | "few_readings";
  readings?: number;
}
