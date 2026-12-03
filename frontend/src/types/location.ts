export interface LocationNode {
  id: string;
  parentId: string | null;
  name: string;
  kind: string | null;
  notes: string | null;
  sortOrder: number;
  itemCount: number;
  totalItemCount: number;
  children: LocationNode[];
}

export interface Breadcrumb {
  id: string;
  name: string;
  kind: string | null;
}

export interface LocationDetail {
  id: string;
  parentId: string | null;
  name: string;
  kind: string | null;
  notes: string | null;
  breadcrumbs: Breadcrumb[];
  itemCount: number;
  totalItemCount: number;
}

export interface LocationItem {
  id: string;
  title: string;
  collectionId: string;
  collectionName?: string | null;
  condition: string | null;
  locationId: string | null;
  locationPath: string | null;
}

export interface LocationInput {
  name: string;
  parentId?: string | null;
  kind?: string | null;
  notes?: string | null;
}

export type LabelKind = "location" | "item";

export interface LabelRef {
  kind: LabelKind;
  id: string;
}

export interface Label extends LabelRef {
  title: string;
  subtitle: string | null;
  url: string;
  svg: string;
}

export interface ResolvedTarget {
  kind: LabelKind;
  id: string;
  path: string;
}

export type AuditEntryStatus = "pending" | "found" | "missing" | "surplus";

export interface AuditSummary {
  expected: number;
  found: number;
  missing: number;
  surplus: number;
  pending: number;
}

export interface AuditEntry {
  id: string;
  itemId: string;
  title: string;
  status: AuditEntryStatus;
  previousLocationId: string | null;
  previousLocationPath: string | null;
}

export interface Audit {
  id: string;
  locationId: string;
  locationPath: string;
  includeDescendants: boolean;
  status: "open" | "closed";
  appliedAt: string | null;
  summary: AuditSummary;
  entries: AuditEntry[];
}

export interface AuditListItem {
  id: string;
  locationId: string;
  locationPath: string;
  status: "open" | "closed";
  createdAt: string;
  appliedAt: string | null;
  summary: AuditSummary;
}

export interface AuditApplyResult {
  movedSurplus: number;
  unassignedMissing: number;
}
