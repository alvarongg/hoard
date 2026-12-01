export type ShelfGroupBy = "none" | "location" | "platform" | "kind" | "condition";
export type ShelfSort = "title" | "year" | "acquired" | "recent";

export interface ShelfEntry {
  id: string;
  title: string;
  platform: string | null;
  kind: string | null;
  year: number | null;
  condition: string | null;
  location: string | null;
  coverUrl: string | null;
  coverFallbackUrl?: string | null;
  photoPath: string | null;
  group: string | null;
}

export interface ShelfGroup {
  label: string;
  count: number;
}

export interface ShelfPage {
  items: ShelfEntry[];
  total: number;
  skip: number;
  limit: number;
  groupBy: ShelfGroupBy;
  sort: ShelfSort;
  groups: ShelfGroup[];
}
