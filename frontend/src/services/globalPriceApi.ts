import { fetchApi } from "./api";
import type { GlobalPrice } from "../types/globalPrice";

export const globalPriceApi = {
  get: (catalogItemId: string): Promise<GlobalPrice> =>
    fetchApi<GlobalPrice>(`/catalog-items/${catalogItemId}/global-price`),
};
