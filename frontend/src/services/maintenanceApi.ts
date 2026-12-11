import { fetchApi, toSnakeCase } from "./api";
import type { MaintenanceSchedule } from "../types/collectorWorkflow";
import type {
  LinkInput,
  LinkKind,
  MaintenanceEntry,
  MaintenanceLink,
  MaintenanceRange,
  StockDeduction,
} from "../types/maintenance";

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

  addLink: (scheduleId: string, data: LinkInput): Promise<MaintenanceLink> =>
    fetchApi<MaintenanceLink>(`/maintenance/${scheduleId}/links`, {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  updateLink: (linkId: string, data: { kind?: LinkKind; title?: string | null }): Promise<MaintenanceLink> =>
    fetchApi<MaintenanceLink>(`/maintenance/links/${linkId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  deleteLink: (linkId: string): Promise<void> =>
    fetchApi<void>(`/maintenance/links/${linkId}`, { method: "DELETE" }),
};
