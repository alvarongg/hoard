import { fetchApi } from "./api";
import type { AuditEntry, AuditFilters } from "../types/audit";

export const auditApi = {
  list: (filters: AuditFilters = {}, skip = 0, limit = 100): Promise<AuditEntry[]> => {
    const sp = new URLSearchParams({ skip: String(skip), limit: String(limit) });
    if (filters.entityType) sp.set("entity_type", filters.entityType);
    if (filters.entityId) sp.set("entity_id", filters.entityId);
    if (filters.actor) sp.set("actor", filters.actor);
    return fetchApi<AuditEntry[]>(`/audit?${sp.toString()}`);
  },
};
