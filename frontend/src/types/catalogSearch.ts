export type CatalogKind =
  | "videogame"
  | "console"
  | "accessory"
  | "music_vinyl"
  | "music_cd"
  | "book";

export interface FacetValue {
  value: string;
  count: number;
}

export interface VariantSummary {
  id: string;
  region: string | null;
  country: string | null;
  language: string | null;
}

export interface RegionalVariant {
  id: string;
  isCurrent: boolean;
  title: string;
  region: string | null;
  country: string | null;
  language: string | null;
  releaseDate: string | null;
  barcode: string | null;
  sku: string | null;
  publisher: string | null;
  coverImageUrl: string | null;
  pricechartingUrl: string | null;
}

export interface RegionalVariants {
  variants: RegionalVariant[];
  differingFields: string[];
}

export interface CatalogSearchCard {
  id: string;
  title: string;
  subtitle: string | null;
  catalogId: string;
  catalogName: string;
  kind: string | null;
  brand: string | null;
  platform: string | null;
  region: string | null;
  country: string | null;
  language: string | null;
  variation: string | null;
  releaseYear: number | null;
  /** Sub-category and main category of the item's catalog. */
  subCategoryId?: string | null;
  mainCategoryId?: string | null;
  mainCategoryName?: string | null;
  coverUrl: string | null;
  coverLocalUrl: string | null;
  imageCount: number;
  /** Pictures waiting to be classified (brought by the extension). */
  pendingImages?: number;
  relatedItemsGroup: string | null;
  isCurrent?: boolean;
  variantKey?: string | null;
  /** Items sharing this card's product across regions/languages (grouped search). */
  variantCount?: number;
  variants?: VariantSummary[];
  /** [start, end) ranges of the title that matched the query. */
  highlight?: { title: number[][]; subtitle: number[][] };
}

export interface CatalogSearchResponse {
  items: CatalogSearchCard[];
  total: number;
  skip: number;
  limit: number;
  facets?: Record<string, FacetValue[] | { unlicensed: number }>;
  yearRange?: { min: number | null; max: number | null };
  /** True when the plain query found nothing and typo tolerance was applied. */
  fuzzy?: boolean;
  didYouMean?: string | null;
}

export interface CatalogImage {
  url: string;
  type: string;
  source?: string | null;
  /** Human page of the image (GitHub blob / Commons file page). */
  pageUrl?: string | null;
  license?: string | null;
  manual: boolean;
  localUrl: string | null;
  /** Pictures brought from the web by the extension. */
  originUrl?: string | null;
  thumbUrl?: string | null;
  width?: number | null;
  height?: number | null;
  addedAt?: string | null;
}

/** Data provenance entry (catalog format v2.1). */
export interface SourceEntry {
  name: string;
  url?: string | null;
  kind: "data" | "image" | "metadata" | string;
}

export interface ExternalLink {
  site: string;
  url: string;
  verified: boolean;
}

export const IMAGE_TYPES = [
  "box_front",
  "box_back",
  "cartridge",
  "disc",
  "manual",
  "title_screen",
  "screenshot",
  "console",
  "photo",
  "insert",
  "other",
] as const;

/** Type of a picture whose part has not been chosen yet. */
export const UNASSIGNED_IMAGE_TYPE = "unassigned";

export interface MirrorStatus {
  total: number;
  done: number;
  pending: number;
  failed: number;
  missing: number;
  /** Pending rows waiting for an automatic retry (rate limits, server errors). */
  retrying: number;
  /** status -> failure reason -> count. */
  reasons: Record<string, Record<string, number>>;
  mirroredBytes: number;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  job: {
    running: boolean;
    phase: string;
    processed: number;
    succeeded: number;
    failed: number;
    retryLater?: number;
    error: string | null;
  };
}

export interface MirrorFailure {
  url: string;
  error: string | null;
  attempts: number;
  kind?: string | null;
}

export interface ComponentTemplateEntry {
  key: string;
  nameEs: string | null;
  nameEn: string | null;
  role: string;
  default: boolean;
}
