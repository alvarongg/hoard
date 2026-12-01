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
  coverUrl: string | null;
  coverLocalUrl: string | null;
  imageCount: number;
  relatedItemsGroup: string | null;
  isCurrent?: boolean;
}

export interface CatalogSearchResponse {
  items: CatalogSearchCard[];
  total: number;
  skip: number;
  limit: number;
  facets?: Record<string, FacetValue[] | { unlicensed: number }>;
  yearRange?: { min: number | null; max: number | null };
}

export interface CatalogImage {
  url: string;
  type: string;
  source?: string | null;
  manual: boolean;
  localUrl: string | null;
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
  "other",
] as const;

export interface MirrorStatus {
  total: number;
  done: number;
  pending: number;
  failed: number;
  missing: number;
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
    error: string | null;
  };
}

export interface MirrorFailure {
  url: string;
  error: string | null;
  attempts: number;
}

export interface ComponentTemplateEntry {
  key: string;
  nameEs: string | null;
  nameEn: string | null;
  role: string;
  default: boolean;
}
