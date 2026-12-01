import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { auditsApi } from "../services/locationsApi";
import type { Audit, AuditApplyResult, AuditListItem } from "../types/location";

const KEY = ["audits"] as const;

export function useAuditList() {
  return useQuery<AuditListItem[], Error>({ queryKey: KEY, queryFn: auditsApi.list });
}

export function useAuditCreate() {
  const queryClient = useQueryClient();
  return useMutation<Audit, Error, { locationId: string; includeDescendants: boolean }>({
    mutationFn: ({ locationId, includeDescendants }) =>
      auditsApi.create(locationId, includeDescendants),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

/**
 * State and actions of one audit session.
 *
 * `onScan(code)` is the single entry point for any input source (manual list,
 * camera scanner): it accepts a label URL or an item id and marks it as found.
 */
export function useInventoryAudit(auditId: string | undefined) {
  const queryClient = useQueryClient();
  const queryKey = [...KEY, auditId];
  const query = useQuery<Audit, Error>({
    queryKey,
    queryFn: () => auditsApi.get(auditId as string),
    enabled: Boolean(auditId),
  });
  const setAudit = (audit: Audit) => {
    queryClient.setQueryData(queryKey, audit);
    void queryClient.invalidateQueries({ queryKey: KEY, exact: true });
  };

  const scan = useMutation<Audit, Error, string>({
    mutationFn: (code) => auditsApi.scan(auditId as string, code),
    onSuccess: setAudit,
  });
  const mark = useMutation<
    Audit,
    Error,
    { itemId: string; status: "found" | "missing" | "pending" }
  >({
    mutationFn: ({ itemId, status }) => auditsApi.mark(auditId as string, itemId, status),
    onSuccess: setAudit,
  });
  const close = useMutation<Audit, Error, void>({
    mutationFn: () => auditsApi.close(auditId as string),
    onSuccess: setAudit,
  });
  const apply = useMutation<AuditApplyResult, Error, boolean>({
    mutationFn: (unassignMissing) => auditsApi.apply(auditId as string, unassignMissing),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
      void queryClient.invalidateQueries({ queryKey: ["locations"] });
    },
  });

  return { ...query, scan, mark, close, apply, onScan: scan.mutateAsync };
}
