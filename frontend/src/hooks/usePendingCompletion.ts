import { useMutation, useQueryClient } from "@tanstack/react-query";

import { fetchApi } from "../services/api";
import { collectorWorkflowApi } from "../services/collectorWorkflowApi";
import type { Pending } from "../types/collectorWorkflow";

const ENDPOINTS: Record<string, { path: string; method: "PATCH" | "PUT" } | undefined> = {
  supplier: { path: "/suppliers", method: "PATCH" },
  catalog: { path: "/catalogs", method: "PUT" },
  catalog_item: { path: "/catalog-items", method: "PUT" },
};

interface CompleteArgs {
  pending: Pending;
  /** snake_case field -> value typed by the user (empty = still missing). */
  values: Record<string, string>;
}

/**
 * Saves the typed values on the real entity, then closes only the fields that
 * were filled in (the pending disappears when none remain).
 */
export function usePendingCompletion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ pending, values }: CompleteArgs) => {
      const filled = Object.entries(values)
        .map(([field, value]) => [field, value.trim()] as const)
        .filter(([, value]) => value !== "");
      if (filled.length === 0) return null;
      const target = ENDPOINTS[pending.entityType];
      if (!target) throw new Error(pending.entityType);
      await fetchApi(`${target.path}/${pending.entityId}`, {
        method: target.method,
        body: JSON.stringify(Object.fromEntries(filled)),
      });
      return collectorWorkflowApi.resolvePending(
        pending.id,
        filled.map(([field]) => field),
      );
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["pending"] });
      void qc.invalidateQueries({ queryKey: ["suppliers"] });
      void qc.invalidateQueries({ queryKey: ["catalogs"] });
      void qc.invalidateQueries({ queryKey: ["catalog-item"] });
    },
  });
}
