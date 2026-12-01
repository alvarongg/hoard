import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { maintenanceApi } from "../services/maintenanceApi";
import type { MaintenanceRange } from "../types/maintenance";

/** Maintenance across all items (list / calendar) with a "mark done" action. */
export function useMaintenancePlanner(range: MaintenanceRange) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["maintenance-planner", range.state, range.start ?? "", range.end ?? ""],
    queryFn: () => maintenanceApi.list(range),
  });
  const complete = useMutation({
    mutationFn: (scheduleId: string) => maintenanceApi.complete(scheduleId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["maintenance-planner"] });
      void qc.invalidateQueries({ queryKey: ["maintenance"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
  return { ...query, complete };
}

/** Mark one schedule done from anywhere (item page, planner, notifications). */
export function useCompleteMaintenance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (scheduleId: string) => maintenanceApi.complete(scheduleId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["maintenance-planner"] });
      void qc.invalidateQueries({ queryKey: ["maintenance"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}
