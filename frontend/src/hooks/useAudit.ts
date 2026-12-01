import { useQuery } from "@tanstack/react-query";
import { auditApi } from "../services/auditApi";
import type { AuditEntry, AuditFilters } from "../types/audit";

export function useAudit(filters: AuditFilters, enabled = true) {
  return useQuery<AuditEntry[], Error>({
    queryKey: ["audit", filters],
    queryFn: () => auditApi.list(filters),
    enabled,
  });
}
