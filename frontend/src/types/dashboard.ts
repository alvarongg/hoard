import type { ItemOrigin } from "./itemOrigin";

export interface DashboardCollection {
  id: string;
  name: string;
  items: number;
  goal: number | null;
  completionPct: number | null;
  paidUsd: number;
  valueUsd: number;
}

export interface DashboardSummary {
  itemsOwned: number;
  collectionsCount: number;
  paidUsd: number;
  paidArs: number;
  valueUsd: number;
  valueArs: number;
  gainPct: number | null;
  paidUnknown: number;
  valueSources: Record<string, number>;
  fxRate: number | null;
  collections: DashboardCollection[];
}

export interface WishlistOffer {
  id: string;
  title: string;
  maxPrice: number;
  maxCurrency: string;
  maxUsd: number;
  watchId: string;
  shop: string;
  url: string;
  price: number | null;
  currency: string | null;
  priceUsd: number;
  inStock: boolean | null;
  observedAt: string;
  overPct?: number;
}

export interface DashboardWishlist {
  count: number;
  budgetUsd: number;
  underTargetCount: number;
  underTarget: WishlistOffer[];
  closest: WishlistOffer[];
  recent: { id: string; title: string; createdAt: string }[];
  ownedOtherEdition: { id: string; title: string }[];
  ownedOtherEditionCount: number;
}

export interface ScanEntry {
  observationId: string;
  watchId: string;
  title: string;
  shop: string;
  source: string | null;
  at: string;
  ok: boolean;
  price: number | null;
  currency: string | null;
  inStock: boolean | null;
  stockChange: "in_stock" | "out_of_stock" | null;
  previousPrice: number | null;
  error: string | null;
}

export interface ScanError {
  watchId: string;
  title: string;
  shop: string;
  error: string | null;
  at: string | null;
  needsAttention: boolean;
}

export interface DashboardScans {
  latest: ScanEntry[];
  errors: ScanError[];
  nextCheck: { watchId: string; title: string; shop: string; dueAt: string } | null;
}

export type Verdict =
  | "real_up"
  | "real_down"
  | "fx_driven_up"
  | "fx_driven_down"
  | "flat"
  | "mixed"
  | "unknown";

export interface Mover {
  id: string;
  title: string;
  shop?: string;
  copies?: number;
  collectionId?: string;
  fromUsd: number;
  toUsd: number;
  pctUsd: number | null;
  pctArs: number | null;
  verdict: Verdict;
  spark: number[];
}

export interface MoverSplit {
  drops: Mover[];
  rises: Mover[];
}

export interface MoversPeriod {
  days: number;
  wishlist: MoverSplit;
  owned: MoverSplit;
}

export type MoversByPeriod = Record<string, MoversPeriod>;

export interface DashboardAlert {
  key: string;
  kind: "under_target" | "back_in_stock" | "new_low" | "watch_failing" | "warranty_expiring";
  title: string;
  wishlistItemId?: string;
  shop?: string;
  /** warranty_expiring: owned copy, its collection, expiry date and days left. */
  itemId?: string;
  collectionId?: string;
  expiresOn?: string;
  daysLeft?: number;
  price?: number | null;
  currency?: string | null;
  target?: number;
  targetCurrency?: string;
  previous?: number;
  error?: string | null;
  streak?: number;
  at: string | null;
  dismissed?: boolean;
}

export interface DashboardAlerts {
  items: DashboardAlert[];
  count: number;
}

export interface ActivityEvent {
  kind: "added" | "updated" | "wishlist_acquired";
  title: string;
  itemId: string | null;
  collectionId: string;
  at: string;
}

export interface ValuePoint {
  date: string;
  paidUsd: number;
  valueUsd: number;
  paidArs: number;
  valueArs: number;
}

export interface QualityEntry {
  id: string;
  title: string;
  collectionId?: string;
  catalogId?: string;
  catalogName?: string;
}

export interface DashboardQuality {
  noPhotoCount: number;
  noPhoto: QualityEntry[];
  editedCatalogCount: number;
  editedCatalog: QualityEntry[];
  unverifiedCount: number | null;
  unverified: QualityEntry[];
}

export interface Dashboard {
  generatedAt: string;
  summary: DashboardSummary;
  wishlist: DashboardWishlist;
  scans: DashboardScans;
  movers: MoversByPeriod;
  alerts: DashboardAlerts;
  activity: ActivityEvent[];
  valueHistory: { points: ValuePoint[] };
  quality: DashboardQuality;
}

export type WidgetKey =
  | "summary"
  | "wishlist"
  | "scans"
  | "movers"
  | "alerts"
  | "activity"
  | "value-history"
  | "quality";

// -- Collection search ---------------------------------------------------------

export interface SearchHit {
  id: string;
  collectionId: string;
  collections: { id: string; name: string }[];
  title: string;
  edition: string | null;
  catalogId: string;
  catalogItemId?: string;
  catalogName: string;
  kind: string | null;
  platform: string | null;
  region: string | null;
  serialNumber?: string | null;
  lotNumber?: string | null;
  country: string | null;
  year: number | null;
  condition: string;
  partsCode: string | null;
  highlight?: { title: number[][] };
  authenticity: string;
  toComplete: boolean;
  toImprove: boolean;
  source: string | null;
  tags: string[];
  acquiredAt: string | null;
  purchasePrice: number | null;
  purchaseCurrency: string;
  paidUsd: number | null;
  valueUsd: number | null;
  valueSource: "pricecharting" | "observed" | "paid" | "none";
  changePct: number | null;
  photoPath: string | null;
  coverImageUrl: string | null;
  coverFallbackUrl?: string | null;
  origin?: ItemOrigin | null;
  createdAt: string;
}

export interface FacetValue {
  value: string;
  label?: string;
  count: number;
}

export type FacetName =
  | "collection"
  | "kind"
  | "platform"
  | "region"
  | "condition"
  | "parts"
  | "authenticity"
  | "source";

export interface SearchResult {
  items: SearchHit[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  sort: string;
  facets: Record<FacetName, FacetValue[]>;
  fuzzy?: boolean;
}
