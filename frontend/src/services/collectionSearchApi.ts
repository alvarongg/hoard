import { fetchApi } from "./api";
import type { SearchResult } from "../types/dashboard";

export const collectionSearchApi = {
  search: (params: URLSearchParams): Promise<SearchResult> =>
    fetchApi<SearchResult>(`/my-items/search?${params.toString()}`),
  addToCollection: (itemId: string, collectionId: string): Promise<unknown> =>
    fetchApi(`/items/${itemId}/collections/${collectionId}`, { method: "POST" }),
};
