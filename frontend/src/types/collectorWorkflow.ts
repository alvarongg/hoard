import type { LinkInput, MaintenanceLink, MaintenanceMaterial, MaterialInput } from "./maintenance";

export interface OwnershipEntry {
  collectionItemId: string;
  collectionId: string;
  collectionName: string;
  condition: string;
}

export interface Ownership {
  catalogItemId: string;
  owned: boolean;
  count: number;
  entries: OwnershipEntry[];
}

export interface SupplierQuickAdd {
  name: string;
  country?: string | null;
}

export interface CatalogQuickAdd {
  name: string;
  tematica: string;
  isPrimary?: boolean;
}

export interface PendingEntityInfo {
  exists: boolean;
  title?: string | null;
  subtitle?: string | null;
  coverUrl?: string | null;
  coverFallbackUrl?: string | null;
  catalogId?: string | null;
  catalogName?: string | null;
  subCategoryName?: string | null;
  year?: number | null;
  region?: string | null;
  collectionId?: string | null;
  collectionName?: string | null;
  collectionItemId?: string | null;
  currentValues: Record<string, string | null>;
}

export interface Pending {
  id: string;
  entityType: "collection_item" | "catalog" | "catalog_item" | "supplier";
  entityId: string;
  missingFields: string[];
  status: string;
  createdAt: string;
  resolvedAt?: string | null;
  entity?: PendingEntityInfo | null;
}

export interface MaintenanceSchedule {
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
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceCreate {
  maintenanceType: string;
  dueDate: string;
  notes?: string | null;
  intervalDays?: number | null;
  materials?: MaterialInput[];
  links?: LinkInput[];
}
