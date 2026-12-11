export interface LookupMatch {
  catalogItemId: string;
  catalogId: string;
  catalogName: string;
  title: string;
  coverImageUrl: string | null;
  barcode: string | null;
  ownedCount: number;
}

export interface LookupResponse {
  code: string | null;
  valid: boolean;
  matches: LookupMatch[];
  ownedItemIds: string[];
}

/** Free-text fields whose existing values can be listed (backend allow-list). */
export type LookupValueField =
  | "maintenance_type"
  | "accessory_category"
  | "collection_theme"
  | "manufacturer"
  | "publisher"
  | "developer"
  | "variation"
  | "brand";

export interface ExistingValue {
  value: string;
  count: number;
}
