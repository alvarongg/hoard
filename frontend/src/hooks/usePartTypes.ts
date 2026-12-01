import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { partTypesApi } from "../services/partTypesApi";
import type { PartEntry, PartType, PartTypeCreate } from "../types/partType";

export function usePartTypes() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["part-types"], queryFn: () => partTypesApi.list() });
  const refresh = () => qc.invalidateQueries({ queryKey: ["part-types"] });
  const create = useMutation({
    mutationFn: (data: PartTypeCreate) => partTypesApi.create(data),
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: Partial<Pick<PartType, "nameEs" | "nameEn" | "role">>;
    }) => partTypesApi.update(id, data),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: (id: string) => partTypesApi.remove(id), onSuccess: refresh });
  return { ...query, create, update, remove };
}

/** Admin: write / reset the parts override of one catalog item. */
export function useItemPartsOverride(itemId: string) {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["catalog-item", itemId] });
    void qc.invalidateQueries({ queryKey: ["catalog-item", itemId, "components"] });
    void qc.invalidateQueries({ queryKey: ["itemParts"] });
  };
  const save = useMutation({
    mutationFn: (parts: PartEntry[]) => partTypesApi.setItemParts(itemId, parts),
    onSuccess: refresh,
  });
  const reset = useMutation({ mutationFn: () => partTypesApi.resetItemParts(itemId), onSuccess: refresh });
  const applyToCatalog = useMutation({
    mutationFn: ({
      catalogId,
      parts,
      clearOverrides,
    }: {
      catalogId: string;
      parts: PartEntry[];
      clearOverrides: boolean;
    }) => partTypesApi.setCatalogParts(catalogId, parts, clearOverrides),
    onSuccess: refresh,
  });
  return { save, reset, applyToCatalog };
}
