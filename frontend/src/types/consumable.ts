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

export interface Consumable {
  id: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  minStock: number;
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
}

export interface ConsumableSummary {
  total: number;
  lowCount: number;
  outCount: number;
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
}
