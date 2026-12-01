import type { SourceEntry } from "./catalogSearch";

export interface Catalog {
  id: string;
  subCategoryId: string;
  name: string;
  description: string | null;
  totalItems: number;
  isActive: boolean;
  isOfficial?: boolean;
  kind?: string | null;
  brand?: string | null;
  platform?: string | null;
  media?: string | null;
  sources?: SourceEntry[] | null;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogCreate {
  subCategoryId: string;
  name: string;
  description?: string;
}

export interface CatalogUpdate {
  name?: string;
  description?: string;
  isActive?: boolean;
}

export interface BatchImportError {
  row: number;
  message: string;
}

export interface BatchImportResult {
  createdCount: number;
  errorCount: number;
  errors: BatchImportError[];
}
