import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { maintenanceApi } from "../services/maintenanceApi";
import type { MaintenanceRange } from "../types/maintenance";

/** A bare id completes without touching stock; the object form can deduct the task's materials. */
export type CompleteArgs = string | { id: string; deductStock: boolean };

function runComplete(args: CompleteArgs) {
  return typeof args === "string"
    ? maintenanceApi.complete(args)
    : maintenanceApi.complete(args.id, args.deductStock);
}

/** Maintenance across all items (list / calendar) with a "mark done" action. */
export function useMaintenancePlanner(range: MaintenanceRange) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["maintenance-planner", range.state, range.start ?? "", range.end ?? ""],
    queryFn: () => maintenanceApi.list(range),
  });
  const complete = useMutation({
    mutationFn: runComplete,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["maintenance-planner"] });
      void qc.invalidateQueries({ queryKey: ["maintenance"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["consumables"] });
    },
  });
  return { ...query, complete };
}

/** Mark one schedule done from anywhere (item page, planner, notifications). */
export function useCompleteMaintenance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: runComplete,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["maintenance-planner"] });
      void qc.invalidateQueries({ queryKey: ["maintenance"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      void qc.invalidateQueries({ queryKey: ["consumables"] });
    },
  });
}
