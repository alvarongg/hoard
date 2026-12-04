import { fetchApi } from "./api";
import type { CopiesComparison, DuplicateCheck } from "../types/itemCopies";

export const itemCopiesApi = {
  duplicateCheck: (collectionId: string, catalogItemId: string): Promise<DuplicateCheck> =>
    fetchApi<DuplicateCheck>(
      `/collections/${collectionId}/duplicate-check?catalog_item_id=${encodeURIComponent(catalogItemId)}`,
    ),

  compare: (itemId: string, collectionId?: string): Promise<CopiesComparison> =>
    fetchApi<CopiesComparison>(
      `/items/${itemId}/copies${collectionId ? `?collection_id=${encodeURIComponent(collectionId)}` : ""}`,
    ),
};
