import { fetchApi, toSnakeCase } from "./api";
import type { TrashCount, TrashEntityType, TrashEntry, TrashSettings } from "../types/trash";

export const trashApi = {
  list: (entityType?: TrashEntityType): Promise<TrashEntry[]> =>
    fetchApi<TrashEntry[]>(`/trash${entityType ? `?entity_type=${entityType}` : ""}`),
  restore: (entityType: TrashEntityType, id: string): Promise<TrashEntry> =>
    fetchApi<TrashEntry>(`/trash/${entityType}/${id}/restore`, { method: "POST" }),
  purge: (entityType: TrashEntityType, id: string): Promise<void> =>
    fetchApi<void>(`/trash/${entityType}/${id}`, { method: "DELETE" }),
  empty: (): Promise<TrashCount> => fetchApi<TrashCount>("/trash", { method: "DELETE" }),
  getSettings: (): Promise<TrashSettings> => fetchApi<TrashSettings>("/trash/settings"),
  updateSettings: (data: TrashSettings): Promise<TrashSettings> =>
    fetchApi<TrashSettings>("/trash/settings", {
      method: "PUT",
      body: JSON.stringify(toSnakeCase(data)),
    }),
};
