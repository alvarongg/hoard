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
