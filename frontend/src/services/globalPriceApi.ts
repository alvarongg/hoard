import { fetchApi } from "./api";
import type { GlobalPrice, PriceChartingTarget, PriceChartingTargetKind } from "../types/globalPrice";

export const globalPriceApi = {
  get: (catalogItemId: string): Promise<GlobalPrice> =>
    fetchApi<GlobalPrice>(`/catalog-items/${catalogItemId}/global-price`),
};

const TARGET_PATHS: Record<PriceChartingTargetKind, string> = {
  catalog: "/catalog-items",
  wishlist: "/wishlist",
  collection: "/collection-items",
};

export const priceChartingUrlApi = {
  get: (kind: PriceChartingTargetKind, id: string): Promise<PriceChartingTarget> =>
    fetchApi<PriceChartingTarget>(`${TARGET_PATHS[kind]}/${id}/pricecharting`),
  /** `null` (or blank) resets the item to the URL it inherits. */
  set: (kind: PriceChartingTargetKind, id: string, url: string | null): Promise<PriceChartingTarget> =>
    fetchApi<PriceChartingTarget>(`${TARGET_PATHS[kind]}/${id}/pricecharting-url`, {
      method: "PUT",
      body: JSON.stringify({ url }),
    }),
};
