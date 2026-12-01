import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fieldSchemasApi } from "../services/fieldSchemasApi";
import type { FieldSchema, FieldSchemaCreate, FieldSchemaUpdate } from "../types/fieldSchema";

export function useFieldSchemas(subCategoryId: string | null | undefined) {
  const qc = useQueryClient();
  const key = ["field-schemas", subCategoryId ?? ""] as const;
  const refresh = () => qc.invalidateQueries({ queryKey: ["field-schemas"] });

  const query = useQuery<FieldSchema[], Error>({
    queryKey: key,
    queryFn: () => fieldSchemasApi.list(subCategoryId ?? ""),
    enabled: !!subCategoryId,
  });
  const create = useMutation<FieldSchema, Error, FieldSchemaCreate>({
    mutationFn: (data) => fieldSchemasApi.create(data),
    onSuccess: refresh,
  });
  const update = useMutation<FieldSchema, Error, { id: string; data: FieldSchemaUpdate }>({
    mutationFn: ({ id, data }) => fieldSchemasApi.update(id, data),
    onSuccess: refresh,
  });
  const remove = useMutation<void, Error, string>({
    mutationFn: (id) => fieldSchemasApi.remove(id),
    onSuccess: refresh,
  });
  return { ...query, create, update, remove };
}
