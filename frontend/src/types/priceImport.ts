export const PRICE_IMPORT_FIELDS = [
  "price",
  "itemId",
  "ean",
  "upc",
  "sku",
  "isbn",
  "name",
  "currency",
  "condition",
  "priceDate",
  "isComplete",
  "source",
  "region",
  "notes",
] as const;

export type PriceImportField = (typeof PRICE_IMPORT_FIELDS)[number];

export type PriceImportMapping = Partial<Record<PriceImportField, string>>;

export interface PriceImportOptions {
  mapping: PriceImportMapping;
  currency: string;
  condition: string;
  isComplete: boolean;
  source?: string;
  onDuplicate: "skip" | "update";
}

export interface PriceImportRow {
  row: number;
  status: "ok" | "duplicate" | "error";
  error: string | null;
  catalogItemId: string | null;
  title: string | null;
  matchedBy: string | null;
  price: string | null;
  currency: string | null;
}

export interface PriceImportReport {
  columns: string[];
  total: number;
  ok: number;
  duplicates: number;
  errors: number;
  created: number;
  updated: number;
  committed: boolean;
  rows: PriceImportRow[];
  truncated: boolean;
}
