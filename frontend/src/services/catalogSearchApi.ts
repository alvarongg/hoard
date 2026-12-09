import { fetchApi, toSnakeCase } from "./api";
import type { CatalogItem } from "../types/item";
import type {
  CatalogSearchCard,
  CatalogSearchResponse,
  ComponentTemplateEntry,
  MirrorFailure,
  MirrorStatus,
  RegionalVariants,
} from "../types/catalogSearch";

export interface ImageInput {
  url: string;
  type: string;
  manual?: boolean;
  source?: string | null;
}

export const catalogSearchApi = {
  search: (query: string): Promise<CatalogSearchResponse> =>
    fetchApi<CatalogSearchResponse>(`/catalog-search/items?${query}`),

  variants: (itemId: string): Promise<CatalogSearchCard[]> =>
    fetchApi<CatalogSearchCard[]>(`/catalog-items/${itemId}/variants`),

  regionalVariants: (itemId: string): Promise<RegionalVariants> =>
    fetchApi<RegionalVariants>(`/catalog-items/${itemId}/regional-variants`),

  components: (
    itemId: string,
  ): Promise<{ source: string; components: ComponentTemplateEntry[] }> =>
    fetchApi(`/catalog-items/${itemId}/components`),

  uploadPhotos: (itemId: string, files: File[], type: string): Promise<CatalogItem> => {
    const form = new FormData();
    for (const f of files) form.append("files", f);
    return fetchApi<CatalogItem>(
      `/catalog-items/${itemId}/photos?type=${encodeURIComponent(type)}`,
      { method: "POST", body: form },
    );
  },

  replaceImages: (itemId: string, images: ImageInput[]): Promise<CatalogItem> =>
    fetchApi<CatalogItem>(`/catalog-items/${itemId}/images`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase({ images })),
    }),

  mirrorStatus: (): Promise<MirrorStatus> => fetchApi<MirrorStatus>("/catalog-images/status"),

  mirrorStart: (retryFailed = false): Promise<unknown> =>
    fetchApi(`/catalog-images/start?retry_failed=${retryFailed}`, { method: "POST" }),

  mirrorStop: (): Promise<unknown> => fetchApi("/catalog-images/stop", { method: "POST" }),

  mirrorFailures: (): Promise<MirrorFailure[]> =>
    fetchApi<MirrorFailure[]>("/catalog-images/failures?limit=50"),
};
