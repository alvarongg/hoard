import type { AutoAssigned } from "./autoAssign";
import type { ItemOrigin } from "./itemOrigin";

export type Urgency = "low" | "medium" | "high" | "critical";
export type Priority = 1 | 2 | 3 | 4 | 5;
export type SightingDecision = "buy" | "pass" | "wait" | "negotiate";

export interface WishlistOwnership {
  /** owned: same catalog item · edition: another edition of the same group · none */
  state: "owned" | "edition" | "none";
  collectionItemId?: string | null;
  /** The owned copy already belongs to the wishlist's collection. */
  inCollection?: boolean;
  editionLabel?: string | null;
  editionCatalogItemId?: string | null;
}

export interface BestOffer {
  watchId: string;
  price: string | number;
  currency: string | null;
  stockStatus: string | null;
  stockQuantity: number | null;
  domain: string | null;
  lastReadAt: string | null;
}

export interface SightingComparison {
  /** Percent relative to PriceCharting for the shop's state; negative = below. */
  pct: number | null;
  verdict: "match" | "below" | "above" | null;
}

/** Lowest latest shop reading (PriceCharting is never a sighting). */
export interface LowestSighting {
  price: number;
  currency: string | null;
  priceUsd: number | null;
  currencyAssumed: boolean;
  condition: string | null;
  completeness: string | null;
  stock: string | null;
  stockQuantity: number | null;
  watchId: string;
  store: string | null;
  domain: string | null;
  url: string | null;
  readAt: string | null;
  comparison: SightingComparison | null;
}

/** Only price reference when no shop has sighted the item. */
export interface PriceChartingReference {
  price: number;
  currency: string;
  condition: string;
  readAt: string | null;
  url: string | null;
}

export interface WishlistCollectionRef {
  id: string;
  name: string;
}

export interface WishlistItem {
  /** Catalogs / sub-categories linked to collections by the call that returned this. */
  autoAssigned?: AutoAssigned[];
  id: string;
  catalogTitle?: string | null;
  catalogCoverImageUrl?: string | null;
  /** Remote original of a mirrored cover, tried when the local copy fails. */
  catalogCoverFallbackUrl?: string | null;
  origin?: ItemOrigin | null;
  /** Catalog holding the item (for links) and pictures still to classify. */
  catalogId?: string | null;
  pendingImages?: number;
  /** Cheapest current reading of the item's price watches (list only). */
  bestOffer?: BestOffer | null;
  lowestSighting?: LowestSighting | null;
  pricechartingReference?: PriceChartingReference | null;
  /** Latest reading of any watch (list only). */
  lastReadAt?: string | null;
  collectionId: string;
  /** Every collection this single entry is sought for (primary first). */
  collectionIds?: string[];
  collections?: WishlistCollectionRef[];
  catalogItemId: string;
  desiredCondition: string | null;
  desiredConditionMin: string | null;
  mustBeComplete: boolean;
  desiredCompletenessDescription: string | null;
  maxPrice: number | null;
  currency: string;
  specificVariantRequired: boolean;
  variantDescription: string | null;
  priority: Priority;
  urgency: Urgency;
  notes: string | null;
  searchNotes: string | null;
  tags: string[] | null;
  isActive: boolean;
  isAcquired: boolean;
  acquiredDate: string | null;
  acquiredCollectionItemId: string | null;
  ownership?: WishlistOwnership | null;
  createdAt: string;
  updatedAt: string;
}

export interface WishlistItemCreate {
  collectionId: string;
  /** Extra collections for the same entry (registered once). */
  collectionIds?: string[];
  catalogItemId: string;
  desiredCondition?: string | null;
  desiredConditionMin?: string | null;
  mustBeComplete?: boolean;
  desiredCompletenessDescription?: string | null;
  maxPrice?: number | null;
  currency?: string;
  specificVariantRequired?: boolean;
  variantDescription?: string | null;
  priority?: Priority;
  urgency?: Urgency;
  notes?: string | null;
  searchNotes?: string | null;
  tags?: string[] | null;
  isActive?: boolean;
}

export interface WishlistItemUpdate {
  collectionIds?: string[];
  desiredCondition?: string | null;
  desiredConditionMin?: string | null;
  mustBeComplete?: boolean;
  desiredCompletenessDescription?: string | null;
  maxPrice?: number | null;
  currency?: string;
  specificVariantRequired?: boolean;
  variantDescription?: string | null;
  priority?: Priority;
  urgency?: Urgency;
  notes?: string | null;
  searchNotes?: string | null;
  tags?: string[] | null;
  isActive?: boolean;
}

export interface PriceAggregates {
  avgPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  totalSightings: number;
  availableSightings: number;
}

export interface WishlistItemDetail extends WishlistItem {
  priceAggregates: PriceAggregates;
}

export interface WishlistAcquire {
  /** Omit it to only mark the wish as acquired, without linking a collection item. */
  acquiredCollectionItemId?: string;
}

export interface Sighting {
  id: string;
  wishlistItemId: string;
  sightedAt: string | null;
  supplierId: string | null;
  locationDescription: string | null;
  url: string | null;
  price: number;
  currency: string;
  condition: string | null;
  isComplete: boolean | null;
  description: string | null;
  imageUrls: string[] | null;
  isAvailable: boolean;
  quantityAvailable: number;
  lastCheckedAt: string | null;
  contacted: boolean;
  contactedAt: string | null;
  contactMethod: string | null;
  responseNotes: string | null;
  decision: SightingDecision | null;
  decisionNotes: string | null;
  decisionDate: string | null;
  createdAt: string;
}

export interface SightingCreate {
  wishlistItemId: string;
  sightedAt?: string | null;
  supplierId?: string | null;
  locationDescription?: string | null;
  url?: string | null;
  price: number;
  currency?: string;
  condition?: string | null;
  isComplete?: boolean | null;
  description?: string | null;
  imageUrls?: string[] | null;
  isAvailable?: boolean;
  quantityAvailable?: number;
  lastCheckedAt?: string | null;
  contacted?: boolean;
  contactedAt?: string | null;
  contactMethod?: string | null;
  responseNotes?: string | null;
  decision?: SightingDecision | null;
  decisionNotes?: string | null;
  decisionDate?: string | null;
}

export interface SightingUpdate {
  sightedAt?: string | null;
  supplierId?: string | null;
  locationDescription?: string | null;
  url?: string | null;
  price?: number;
  currency?: string;
  condition?: string | null;
  isComplete?: boolean | null;
  description?: string | null;
  imageUrls?: string[] | null;
  isAvailable?: boolean;
  quantityAvailable?: number;
  lastCheckedAt?: string | null;
  contacted?: boolean;
  contactedAt?: string | null;
  contactMethod?: string | null;
  responseNotes?: string | null;
  decision?: SightingDecision | null;
  decisionNotes?: string | null;
  decisionDate?: string | null;
}
