import { fetchApi, toSnakeCase } from "./api";
import type {
  WishlistItem,
  WishlistItemCreate,
  WishlistItemUpdate,
  WishlistItemDetail,
  WishlistAcquire,
  WishlistOwnership,
  Sighting,
  SightingCreate,
  SightingUpdate,
} from "../types/wishlist";

export interface WishlistFilters {
  collectionId?: string;
  priority?: number;
  urgency?: string;
  isActive?: boolean;
  includeAcquired?: boolean;
  limit?: number;
}

export const wishlistApi = {
  list: (filters?: WishlistFilters): Promise<WishlistItem[]> => {
    const params = new URLSearchParams();

    if (filters) {
      const snakeFilters = toSnakeCase<Record<string, unknown>>(filters);
      for (const [key, value] of Object.entries(snakeFilters)) {
        if (value !== undefined && value !== null && value !== "") {
          params.append(key, String(value));
        }
      }
    }

    const queryString = params.toString();
    const endpoint = queryString ? `/wishlist?${queryString}` : "/wishlist";

    return fetchApi<WishlistItem[]>(endpoint);
  },

  get: (id: string): Promise<WishlistItemDetail> =>
    fetchApi<WishlistItemDetail>(`/wishlist/${id}`),

  create: (data: WishlistItemCreate): Promise<WishlistItem> =>
    fetchApi<WishlistItem>("/wishlist", {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  update: (id: string, data: WishlistItemUpdate): Promise<WishlistItem> =>
    fetchApi<WishlistItem>(`/wishlist/${id}`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  remove: (id: string): Promise<void> =>
    fetchApi<void>(`/wishlist/${id}`, { method: "DELETE" }),

  acquire: (id: string, data: WishlistAcquire): Promise<WishlistItem> =>
    fetchApi<WishlistItem>(`/wishlist/${id}/acquire`, {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  /** Undo an acquisition: the search is open again (no collection item is deleted). */
  reopen: (id: string): Promise<WishlistItem> =>
    fetchApi<WishlistItem>(`/wishlist/${id}/reopen`, { method: "POST" }),

  ownership: (collectionId: string, catalogItemId: string): Promise<WishlistOwnership> =>
    fetchApi<WishlistOwnership>(
      `/wishlist/ownership?collection_id=${encodeURIComponent(collectionId)}&catalog_item_id=${encodeURIComponent(catalogItemId)}`,
    ),

  /** One click: add an already-owned copy to this wishlist's collection. */
  acquireExisting: (id: string, collectionItemId: string): Promise<WishlistItem> =>
    fetchApi<WishlistItem>(`/wishlist/${id}/acquire-existing`, {
      method: "POST",
      body: JSON.stringify({ collection_item_id: collectionItemId }),
    }),

  // Sightings
  listSightings: (wishlistItemId: string): Promise<Sighting[]> =>
    fetchApi<Sighting[]>(`/wishlist/${wishlistItemId}/sightings`),

  createSighting: (wishlistItemId: string, data: Omit<SightingCreate, "wishlistItemId">): Promise<Sighting> =>
    fetchApi<Sighting>(`/wishlist/${wishlistItemId}/sightings`, {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  updateSighting: (sightingId: string, data: SightingUpdate): Promise<Sighting> =>
    fetchApi<Sighting>(`/sightings/${sightingId}`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  removeSighting: (sightingId: string): Promise<void> =>
    fetchApi<void>(`/sightings/${sightingId}`, { method: "DELETE" }),
};
