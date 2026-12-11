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
  /** Tool: needed by the task but never deducted from stock. */
  reusable?: boolean;
  expiresOn?: string | null;
  /** Expired, or expires before the task is due. */
  expired?: boolean;
}

export interface MaterialInput {
  consumableId: string;
  quantity: number;
  /** Unit of ``quantity``; defaults to the stock unit. */
  unit?: string;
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

export interface ReusableMaterial {
  name: string;
  unit: string;
  quantity: number;
  /** False when the tool has no stock. */
  available: boolean;
}

export interface StockDeduction {
  deducted: DeductedMaterial[];
  skipped: SkippedMaterial[];
  reusable?: ReusableMaterial[];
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
  links?: MaintenanceLink[];
  hasShortage: boolean;
  hasExpiredMaterial?: boolean;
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

export type LinkKind = "manual" | "diagram" | "video" | "purchase" | "other";
export type LinkProvider = "youtube" | "vimeo" | "web";

export interface MaintenanceLink {
  id: string;
  maintenanceId: string;
  url: string;
  title?: string | null;
  kind: LinkKind;
  provider: LinkProvider;
  videoId?: string | null;
  host?: string | null;
  createdAt: string;
}

export interface LinkInput {
  url: string;
  title?: string | null;
  /** Omit to use the kind detected by the server. */
  kind?: LinkKind | null;
}
