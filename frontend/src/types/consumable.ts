export type MovementKind = "in" | "out" | "adjust";

/** Suggested categories (translated); the backend accepts any text. */
export const DEFAULT_CONSUMABLE_CATEGORIES = [
  "batteries",
  "rechargeable",
  "button_cell",
  "chargers",
  "lighting",
  "cleaning",
  "cloths",
  "preservation",
  "adhesives",
  "tools",
  "spare_parts",
  "packaging",
  "storage",
  "stationery",
  "printing",
  "other",
] as const;

/** Category list plus how many consumables each one holds. */
export interface ConsumableCategoryStats {
  categories: string[];
  counts: Record<string, number>;
}

export type ExpiryStatus = "none" | "ok" | "soon" | "expired";
export type ExpiryFilter = "" | "expiring" | "expired" | "any";
export type ConsumableSort = "name" | "expiry";

export interface Consumable {
  id: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  minStock: number;
  /** False for reusable items (tools): maintenance lists them but never deducts stock. */
  consumesOnUse: boolean;
  expiresOn: string | null;
  expiryWarnDays: number;
  expiryStatus: ExpiryStatus;
  daysToExpiry: number | null;
  locationId: string | null;
  locationPath: string | null;
  notes: string | null;
  hasPhoto: boolean;
  isLow: boolean;
  isOut: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ConsumableInput {
  name: string;
  category: string;
  unit: string;
  minStock: number;
  consumesOnUse: boolean;
  expiresOn: string | null;
  expiryWarnDays: number;
  locationId: string | null;
  notes: string | null;
}

export interface ConsumableCreate extends ConsumableInput {
  quantity: number;
}

export interface ConsumableFilters {
  search?: string;
  category?: string;
  lowOnly?: boolean;
  expiry?: ExpiryFilter;
  sort?: ConsumableSort;
}

export interface ConsumableSummary {
  total: number;
  lowCount: number;
  outCount: number;
  expiredCount: number;
  expiringCount: number;
  low: Consumable[];
}

export interface StockMovement {
  id: string;
  consumableId: string;
  kind: MovementKind;
  delta: number;
  quantityAfter: number;
  reason: string | null;
  occurredOn: string;
  maintenanceId: string | null;
  createdAt: string;
}

export interface MovementInput {
  kind: MovementKind;
  quantity: number;
  reason?: string | null;
  occurredOn?: string | null;
  /** Only for "in": new expiry date of the restocked units. */
  expiresOn?: string | null;
}

/** A consumable expiry shown on the maintenance calendar. */
export interface ExpiryEvent {
  consumableId: string;
  name: string;
  expiresOn: string;
  status: ExpiryStatus;
  daysToExpiry: number;
}
