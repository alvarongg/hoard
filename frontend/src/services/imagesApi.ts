import { fetchApi, toSnakeCase } from "./api";
import type { ItemImage } from "../types/image";

export const imagesApi = {
  list: (itemId: string): Promise<ItemImage[]> =>
    fetchApi<ItemImage[]>(`/items/${itemId}/images`),

  upload: async (itemId: string, file: File, componentKey?: string | null): Promise<ItemImage> => {
    const formData = new FormData();
    formData.append("file", file);
    const qs = componentKey ? `?component_key=${encodeURIComponent(componentKey)}` : "";

    return fetchApi<ItemImage>(`/items/${itemId}/images${qs}`, {
      method: "POST",
      body: formData,
    });
  },

  update: (
    imageId: string,
    data: { componentKey?: string | null; isPrimary?: boolean; description?: string | null },
  ): Promise<ItemImage> =>
    fetchApi<ItemImage>(`/images/${imageId}`, {
      method: "PATCH",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  reorder: (itemId: string, ids: string[]): Promise<ItemImage[]> =>
    fetchApi<ItemImage[]>(`/items/${itemId}/images/order`, {
      method: "PUT",
      body: JSON.stringify({ ids }),
    }),

  delete: (imageId: string): Promise<void> =>
    fetchApi<void>(`/images/${imageId}`, { method: "DELETE" }),
};

/** Public URL of an owned-item photo stored under UPLOAD_DIR. */
export function uploadUrl(filePath: string): string {
  return `/uploads/${filePath}`;
}
