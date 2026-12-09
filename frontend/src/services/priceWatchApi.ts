import { fetchApi, toSnakeCase } from "./api";
import type {
  ExtensionStatus,
  ReadingPreview,
  ReadingPreviewRequest,
  WatchConfigVersion,
  WatchEditPatch,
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

  update: (id: string, data: WatchEditPatch): Promise<PriceWatch> =>
    fetchApi<PriceWatch>(`/price-watches/${id}`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  configHistory: (id: string): Promise<WatchConfigVersion[]> =>
    fetchApi<WatchConfigVersion[]>(`/price-watches/${id}/config-history`),

  /** How the app reads a price/stock text with the given currency and format (nothing is stored). */
  preview: (data: ReadingPreviewRequest): Promise<ReadingPreview> =>
    fetchApi<ReadingPreview>("/price-watches/preview", {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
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
