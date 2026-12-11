import { useMutation, useQueryClient } from "@tanstack/react-query";
import { maintenanceApi } from "../services/maintenanceApi";
import type { LinkInput, LinkKind } from "../types/maintenance";

/** Add / edit / delete the external links of one maintenance task. */
export function useMaintenanceLinks(scheduleId: string) {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["maintenance"] });
    void qc.invalidateQueries({ queryKey: ["maintenance-planner"] });
  };
  const add = useMutation({
    mutationFn: (data: LinkInput) => maintenanceApi.addLink(scheduleId, data),
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: ({ id, ...data }: { id: string; kind?: LinkKind; title?: string | null }) =>
      maintenanceApi.updateLink(id, data),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => maintenanceApi.deleteLink(id),
    onSuccess: refresh,
  });
  return { add, update, remove };
}
