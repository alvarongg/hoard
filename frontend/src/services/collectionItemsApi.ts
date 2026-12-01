import { fetchApi, toSnakeCase } from "./api";
import type {
  CollectionItem,
  CollectionItemCreate,
  CollectionItemUpdate,
  ItemParts,
  PartInput,
} from "../types/item";

export interface CollectionItemFilters {
  toComplete?: boolean;
  toImprove?: boolean;
  fromWishlist?: boolean;
  authenticity?: string;
}

export const collectionItemsApi = {
  list: (
    collectionId: string,
    skip = 0,
    limit = 100,
    filters: CollectionItemFilters = {},
  ): Promise<CollectionItem[]> => {
    const sp = new URLSearchParams({ skip: String(skip), limit: String(limit) });
    if (filters.toComplete !== undefined) sp.set("to_complete", String(filters.toComplete));
    if (filters.toImprove !== undefined) sp.set("to_improve", String(filters.toImprove));
    if (filters.fromWishlist !== undefined) sp.set("from_wishlist", String(filters.fromWishlist));
    if (filters.authenticity) sp.set("authenticity", filters.authenticity);
    return fetchApi<CollectionItem[]>(`/collections/${collectionId}/items?${sp.toString()}`);
  },

  get: (id: string): Promise<CollectionItem> => fetchApi<CollectionItem>(`/items/${id}`),

  add: (collectionId: string, data: CollectionItemCreate): Promise<CollectionItem> =>
    fetchApi<CollectionItem>(`/collections/${collectionId}/items`, {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  update: (id: string, data: CollectionItemUpdate): Promise<CollectionItem> =>
    fetchApi<CollectionItem>(`/items/${id}`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  delete: (id: string): Promise<void> =>
    fetchApi<void>(`/items/${id}`, { method: "DELETE" }),

  parts: (id: string): Promise<ItemParts> => fetchApi<ItemParts>(`/items/${id}/parts`),

  updateParts: (id: string, parts: PartInput[]): Promise<ItemParts> =>
    fetchApi<ItemParts>(`/items/${id}/parts`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase({ parts })),
    }),

  addToCollection: (id: string, collectionId: string): Promise<CollectionItem> =>
    fetchApi<CollectionItem>(`/items/${id}/collections/${collectionId}`, { method: "POST" }),

  removeFromCollection: (id: string, collectionId: string): Promise<CollectionItem> =>
    fetchApi<CollectionItem>(`/items/${id}/collections/${collectionId}`, { method: "DELETE" }),
};
