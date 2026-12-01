export interface AuditEntry {
  id: string;
  entityType: string;
  entityId: string;
  entityLabel: string | null;
  action: "created" | "updated" | "deleted" | "restored" | "purged";
  field: string | null;
  oldValue: unknown;
  newValue: unknown;
  actorName: string | null;
  createdAt: string;
}

export interface AuditFilters {
  entityType?: string;
  entityId?: string;
  actor?: string;
}
