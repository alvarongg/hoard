import { fetchApi } from "./api";
import type {
  ExtensionStatus,
  PriceDailyEntry,
  PriceObservation,
  PriceWatch,
  PriceWatchAnalysis,
} from "../types/priceWatch";

export const priceWatchApi = {
  list: (wishlistItemId?: string): Promise<PriceWatch[]> =>
    fetchApi<PriceWatch[]>(
      `/price-watches${wishlistItemId ? `?wishlist_item_id=${wishlistItemId}` : ""}`,
    ),

  update: (
    id: string,
    data: { enabled?: boolean; intervalMinutes?: number },
  ): Promise<PriceWatch> =>
    fetchApi<PriceWatch>(`/price-watches/${id}`, {
      method: "PUT",
      body: JSON.stringify({
        enabled: data.enabled,
        interval_minutes: data.intervalMinutes,
      }),
    }),

  remove: (id: string): Promise<void> =>
    fetchApi<void>(`/price-watches/${id}`, { method: "DELETE" }),

  requestCheck: (id: string): Promise<PriceWatch> =>
    fetchApi<PriceWatch>(`/price-watches/${id}/check`, { method: "POST" }),

  observations: (id: string, days = 365): Promise<PriceObservation[]> =>
    fetchApi<PriceObservation[]>(`/price-watches/${id}/observations?days=${days}`),

  daily: (id: string, days = 365): Promise<PriceDailyEntry[]> =>
    fetchApi<PriceDailyEntry[]>(`/price-watches/${id}/daily?days=${days}`),

  extensionStatus: (): Promise<ExtensionStatus> =>
    fetchApi<ExtensionStatus>("/price-watches/extension-status"),

  analysis: (id: string, days = 365): Promise<PriceWatchAnalysis> =>
    fetchApi<PriceWatchAnalysis>(`/price-watches/${id}/analysis?days=${days}`),
};
