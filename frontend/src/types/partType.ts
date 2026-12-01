export const PART_ROLES = ["primary", "packaging", "documentation", "insert", "accessory"] as const;
export type PartRole = (typeof PART_ROLES)[number];

export interface PartType {
  id: string;
  key: string;
  nameEs: string;
  nameEn: string | null;
  role: PartRole;
  icon?: string | null;
  sortOrder: number;
  isBuiltin: boolean;
}

export interface PartTypeCreate {
  nameEs: string;
  nameEn?: string | null;
  role: PartRole;
}

/** One entry of an item (or catalog) parts override. */
export interface PartEntry {
  key: string;
  nameEs?: string | null;
  nameEn?: string | null;
  role: PartRole;
  default: boolean;
}
