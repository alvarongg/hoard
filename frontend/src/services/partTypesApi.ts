import { fetchApi, toSnakeCase } from "./api";
import type { ComponentTemplateEntry } from "../types/catalogSearch";
import type { PartEntry, PartType, PartTypeCreate } from "../types/partType";

export interface EffectiveComponents {
  source: string;
  components: ComponentTemplateEntry[];
}

export const partTypesApi = {
  list: (q?: string): Promise<PartType[]> =>
    fetchApi<PartType[]>(`/part-types${q ? `?q=${encodeURIComponent(q)}` : ""}`),

  create: (data: PartTypeCreate): Promise<PartType> =>
    fetchApi<PartType>("/part-types", { method: "POST", body: JSON.stringify(toSnakeCase(data)) }),

  update: (id: string, data: Partial<Pick<PartType, "nameEs" | "nameEn" | "role">>): Promise<PartType> =>
    fetchApi<PartType>(`/part-types/${id}`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase(data)),
    }),

  remove: (id: string): Promise<void> => fetchApi<void>(`/part-types/${id}`, { method: "DELETE" }),

  setItemParts: (itemId: string, components: PartEntry[]): Promise<EffectiveComponents> =>
    fetchApi<EffectiveComponents>(`/catalog-items/${itemId}/components`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase({ components })),
    }),

  resetItemParts: (itemId: string): Promise<EffectiveComponents> =>
    fetchApi<EffectiveComponents>(`/catalog-items/${itemId}/components`, { method: "DELETE" }),

  setCatalogParts: (
    catalogId: string,
    components: PartEntry[],
    clearItemOverrides: boolean,
  ): Promise<{ components: PartEntry[]; clearedOverrides: number }> =>
    fetchApi(`/catalogs/${catalogId}/components?clear_item_overrides=${clearItemOverrides}`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase({ components })),
    }),
};
