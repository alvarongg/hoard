import { fetchApi } from "./api";
import type { MaintenanceSchedule } from "../types/collectorWorkflow";
import type { MaintenanceEntry, MaintenanceRange, StockDeduction } from "../types/maintenance";

export interface MaintenanceCompleteResult {
  completed: MaintenanceSchedule;
  next: MaintenanceSchedule | null;
  deduction: StockDeduction | null;
}

export const maintenanceApi = {
  list: ({ state, start, end }: MaintenanceRange): Promise<MaintenanceEntry[]> => {
    const params = new URLSearchParams({ state });
    if (start) params.set("start", start);
    if (end) params.set("end", end);
    return fetchApi<MaintenanceEntry[]>(`/maintenance?${params.toString()}`);
  },

  complete: (scheduleId: string, deductStock = false): Promise<MaintenanceCompleteResult> =>
    fetchApi<MaintenanceCompleteResult>(`/maintenance/${scheduleId}/complete`, {
      method: "POST",
      body: JSON.stringify(deductStock ? { deduct_stock: true } : {}),
    }),
};
