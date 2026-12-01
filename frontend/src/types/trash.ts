export type TrashEntityType = "collection_item" | "catalog_item" | "wishlist_item";

export interface TrashEntry {
  entityType: TrashEntityType;
  entityId: string;
  label: string;
  deletedAt: string;
}

export interface TrashSettings {
  retentionDays: number;
}

export interface TrashCount {
  purged: number;
}
