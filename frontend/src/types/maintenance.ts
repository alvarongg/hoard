export type MaintenanceState = "pending" | "overdue" | "done" | "all";

export interface MaintenanceMaterial {
  consumableId: string | null;
  name: string;
  unit: string;
  quantity: number;
  /** Current stock; null when the consumable was deleted. */
  available: number | null;
  shortage: boolean;
  consumableDeleted: boolean;
}

export interface MaterialInput {
  consumableId: string;
  quantity: number;
}

export interface DeductedMaterial {
  consumableId: string;
  name: string;
  unit: string;
  requested: number;
  quantity: number;
}

export interface SkippedMaterial {
  name: string;
  unit: string;
  requested: number;
  reason: "deleted" | "no_stock";
}

export interface StockDeduction {
  deducted: DeductedMaterial[];
  skipped: SkippedMaterial[];
}

export interface MaintenanceEntry {
  id: string;
  collectionItemId: string;
  maintenanceType: string;
  dueDate: string;
  notes?: string | null;
  intervalDays?: number | null;
  isDone: boolean;
  doneDate?: string | null;
  doneNotes?: string | null;
  stockDeductedAt?: string | null;
  materials: MaintenanceMaterial[];
  hasShortage: boolean;
  itemTitle: string;
  collectionId?: string | null;
  isOverdue: boolean;
  daysUntilDue: number;
}

export interface MaintenanceRange {
  state: MaintenanceState;
  start?: string;
  end?: string;
}
