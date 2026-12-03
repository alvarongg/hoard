import { API_BASE_URL, fetchApi, toSnakeCase } from "./api";
import type {
  Consumable,
  ConsumableCategoryStats,
  ConsumableCreate,
  ConsumableFilters,
  ConsumableInput,
  ConsumableSummary,
  ExpiryEvent,
  MovementInput,
  StockMovement,
} from "../types/consumable";

function filtersQuery({ search, category, lowOnly, expiry, sort }: ConsumableFilters): string {
  const params = new URLSearchParams();
  if (search?.trim()) params.set("search", search.trim());
  if (category) params.set("category", category);
  if (lowOnly) params.set("low_only", "true");
  if (expiry) params.set("expiry", expiry);
  if (sort && sort !== "name") params.set("sort", sort);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

/** URL of the (authenticated) photo; ``version`` busts the cache after a change. */
export function consumablePhotoUrl(id: string, version: string): string {
  return `${API_BASE_URL}/consumables/${id}/photo?v=${encodeURIComponent(version)}`;
}

export const consumablesApi = {
  list: (filters: ConsumableFilters = {}): Promise<Consumable[]> =>
    fetchApi<Consumable[]>(`/consumables${filtersQuery(filters)}`),

  summary: (): Promise<ConsumableSummary> => fetchApi<ConsumableSummary>("/consumables/summary"),

  categories: (): Promise<ConsumableCategoryStats> =>
    fetchApi<ConsumableCategoryStats>("/consumables/categories"),

  create: (data: ConsumableCreate): Promise<Consumable> =>
    fetchApi<Consumable>("/consumables", {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  update: (id: string, data: ConsumableInput): Promise<Consumable> =>
    fetchApi<Consumable>(`/consumables/${id}`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  remove: (id: string): Promise<void> => fetchApi<void>(`/consumables/${id}`, { method: "DELETE" }),

  movements: (id: string): Promise<StockMovement[]> =>
    fetchApi<StockMovement[]>(`/consumables/${id}/movements`),

  addMovement: (id: string, data: MovementInput): Promise<StockMovement> =>
    fetchApi<StockMovement>(`/consumables/${id}/movements`, {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  expiryEvents: (start: string, end: string): Promise<ExpiryEvent[]> =>
    fetchApi<ExpiryEvent[]>(`/maintenance/expiries?start=${start}&end=${end}`),

  uploadPhoto: (id: string, file: File): Promise<Consumable> => {
    const body = new FormData();
    body.append("file", file);
    return fetchApi<Consumable>(`/consumables/${id}/photo`, { method: "PUT", body });
  },

  removePhoto: (id: string): Promise<Consumable> =>
    fetchApi<Consumable>(`/consumables/${id}/photo`, { method: "DELETE" }),
};
