import type { AutoAssigned } from "./autoAssign";
import type { ItemOrigin } from "./itemOrigin";
import type { CatalogImage, ExternalLink, SourceEntry } from "./catalogSearch";

export type ItemCondition =
  | "sealed"
  | "mint"
  | "near_mint"
  | "excellent"
  | "good"
  | "fair"
  | "poor";

export type AcquisitionType =
  | "purchase"
  | "gift"
  | "trade"
  | "found"
  | "inherited";

export type Authenticity = "original" | "repro" | "bootleg";

/** Fixed "purchase source" options (the first five create a supplier on first use). */
export const PURCHASE_SOURCES = [
  "mercadolibre",
  "ebay",
  "amazon",
  "zenmarket",
  "facebook_marketplace",
  "physical_store",
  "fair",
  "gift",
  "other",
] as const;
export type PurchaseSource = (typeof PURCHASE_SOURCES)[number];

export type PartsSummaryCode =
  | "sealed"
  | "cib"
  | "complete_no_manual"
  | "box_only"
  | "manual_only"
  | "loose"
  | "custom";

export interface PartsSummary {
  code: PartsSummaryCode;
  held: string[];
  missing: string[];
}

export interface ImprovePart {
  key: string;
  targetCondition?: ItemCondition | null;
}

export interface PartInput {
  key: string;
  isPresent: boolean;
  condition?: ItemCondition | null;
  conditionNotes?: string | null;
}

/** One part of an owned copy merged with its template entry. */
export interface ItemPart {
  key: string;
  nameEs: string;
  nameEn: string | null;
  role: "primary" | "packaging" | "documentation" | "insert" | "accessory";
  default: boolean;
  componentId: string;
  isPresent: boolean;
  condition: ItemCondition | null;
  conditionNotes: string | null;
  /** The catalog dropped this part after the copy was registered. */
  retired?: boolean;
}

export interface ItemParts {
  parts: ItemPart[];
  summary: PartsSummary | null;
}

export interface CollectionItem {
  /** Catalogs / sub-categories linked to the collection by the call that returned this. */
  autoAssigned?: AutoAssigned[];
  id: string;
  collectionId: string;
  catalogItemId: string;
  barcode?: string | null;
  condition: ItemCondition;
  isComplete: boolean;
  notes: string | null;
  purchasePrice: number | null;
  purchaseCurrency: string;
  /** Currency of the current market value (ISO 4217). */
  currentValueCurrency?: string;
  purchaseDate: string | null;
  acquisitionType: AcquisitionType | null;
  storageLocation: string | null;
  locationId?: string | null;
  supplierId: string | null;
  isAuthentic: boolean;
  authenticity?: Authenticity;
  acquisitionSource?: string | null;
  variantDescription?: string | null;
  toComplete?: boolean;
  toImprove?: boolean;
  improveParts?: ImprovePart[] | null;
  partsSummary?: PartsSummary | null;
  /** Relative upload path of the primary owned photo. */
  primaryImagePath?: string | null;
  collectionIds?: string[];
  fromWishlist?: boolean;
  supplierName?: string | null;
  authenticityNotes: string | null;
  countryOfOrigin: string | null;
  serialNumber?: string | null;
  lotNumber?: string | null;
  region?: string | null;
  warrantyExpiresOn?: string | null;
  conditionNotes: string | null;
  customFields: Record<string, unknown> | null;
  tags?: string[] | null;
  subCategoryId?: string | null;
  catalogTitle: string | null;
  catalogName: string | null;
  catalogCoverImageUrl?: string | null;
  /** Remote original of a mirrored cover, tried when the local copy fails. */
  catalogCoverFallbackUrl?: string | null;
  origin?: ItemOrigin | null;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionItemCreate {
  catalogItemId: string;
  condition: ItemCondition;
  /** Scanned EAN/UPC/ISBN of this copy (canonicalized by the API). */
  barcode?: string | null;
  isComplete?: boolean;
  notes?: string;
  purchasePrice?: number;
  purchaseCurrency?: string;
  purchaseDate?: string;
  acquisitionType?: AcquisitionType;
  storageLocation?: string;
  supplierId?: string | null;
  isAuthentic?: boolean;
  authenticity?: Authenticity;
  purchaseSource?: PurchaseSource;
  acquisitionSource?: string;
  variantDescription?: string;
  toComplete?: boolean;
  toImprove?: boolean;
  improveParts?: ImprovePart[];
  /** Advanced mode: explicit state per part (omitted = template defaults). */
  parts?: PartInput[];
  authenticityNotes?: string;
  countryOfOrigin?: string;
  conditionNotes?: string;
  customFields?: Record<string, unknown>;
  serialNumber?: string | null;
  lotNumber?: string | null;
  region?: string | null;
  warrantyExpiresOn?: string | null;
  tags?: string[];
}

export interface CollectionItemUpdate {
  authenticity?: Authenticity;
  purchaseSource?: PurchaseSource;
  acquisitionSource?: string | null;
  variantDescription?: string | null;
  catalogItemId?: string;
  toComplete?: boolean;
  toImprove?: boolean;
  improveParts?: ImprovePart[];
  condition?: ItemCondition;
  isComplete?: boolean;
  notes?: string;
  purchasePrice?: number;
  purchaseCurrency?: string;
  currentValueCurrency?: string;
  purchaseDate?: string | null;
  acquisitionType?: AcquisitionType;
  storageLocation?: string;
  supplierId?: string | null;
  isAuthentic?: boolean;
  authenticityNotes?: string;
  countryOfOrigin?: string;
  conditionNotes?: string;
  customFields?: Record<string, unknown>;
  serialNumber?: string | null;
  lotNumber?: string | null;
  region?: string | null;
  warrantyExpiresOn?: string | null;
  tags?: string[];
}

export interface CatalogItem {
  id: string;
  catalogId: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  releaseDate: string | null;
  manufacturer: string | null;
  publisher: string | null;
  developer: string | null;
  brand: string | null;
  language: string | null;
  region: string | null;
  rarity: string | null;
  customFields: Record<string, unknown>;
  coverImageUrl: string | null;
  variation: string | null;
  variationDetails: string | null;
  relatedItemsGroup: string | null;
  images: CatalogImage[] | null;
  sources?: SourceEntry[] | null;
  externalLinks?: ExternalLink[] | null;
  coverLocalUrl?: string | null;
  releaseYear?: number | null;
  country?: string | null;
  components?: Record<string, unknown>[] | null;
  createdAt: string;
  updatedAt: string;
}
export interface CatalogItemCreate {
  title: string;
  subtitle?: string;
  description?: string;
  manufacturer?: string;
  publisher?: string;
  developer?: string;
  brand?: string;
  language?: string;
  region?: string;
  rarity?: string;
  customFields?: Record<string, unknown>;
  coverImageUrl?: string;
}
