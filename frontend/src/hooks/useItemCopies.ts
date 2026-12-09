import { useQuery } from "@tanstack/react-query";
import { itemCopiesApi } from "../services/itemCopiesApi";
import type { CopiesComparison, DuplicateCheck } from "../types/itemCopies";

/** Copies of ``catalogItemId`` already held in this collection or in other ones. */
export function useDuplicateCheck(collectionId: string, catalogItemId: string | undefined) {
  return useQuery<DuplicateCheck, Error>({
    queryKey: ["duplicate-check", collectionId, catalogItemId],
    queryFn: () => itemCopiesApi.duplicateCheck(collectionId, catalogItemId ?? ""),
    enabled: !!collectionId && !!catalogItemId,
  });
}

/** Side-by-side state of the sibling copies of an owned item. */
export function useItemCopies(itemId: string, collectionId?: string) {
  return useQuery<CopiesComparison, Error>({
    queryKey: ["items", itemId, "copies", collectionId ?? null],
    queryFn: () => itemCopiesApi.compare(itemId, collectionId),
    enabled: !!itemId,
  });
}
