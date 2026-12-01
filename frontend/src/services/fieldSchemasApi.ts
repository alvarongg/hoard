import { fetchApi, toSnakeCase } from "./api";
import type { FieldSchema, FieldSchemaCreate, FieldSchemaUpdate } from "../types/fieldSchema";

export const fieldSchemasApi = {
  list: (subCategoryId: string): Promise<FieldSchema[]> =>
    fetchApi<FieldSchema[]>(`/field-schemas?sub_category_id=${encodeURIComponent(subCategoryId)}`),
  create: (data: FieldSchemaCreate): Promise<FieldSchema> =>
    fetchApi<FieldSchema>("/field-schemas", {
      method: "POST",
      body: JSON.stringify(toSnakeCase(data)),
    }),
  update: (id: string, data: FieldSchemaUpdate): Promise<FieldSchema> =>
    fetchApi<FieldSchema>(`/field-schemas/${id}`, {
      method: "PUT",
      body: JSON.stringify(toSnakeCase(data)),
    }),
  remove: (id: string): Promise<void> =>
    fetchApi<void>(`/field-schemas/${id}`, { method: "DELETE" }),
};
