import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { gapsApi } from "../services/gapsApi";
import { wishlistApi } from "../services/wishlistApi";
import type { MissingSort } from "../types/gaps";

export const MISSING_PAGE_SIZE = 48;

export function useGapsOverview(collectionId: string | undefined) {
  return useQuery({
    queryKey: ["gaps", collectionId],
    queryFn: () => gapsApi.overview(collectionId as string),
    enabled: Boolean(collectionId),
  });
}

export function useMissingItems(
  collectionId: string | undefined,
  catalogId: string | null,
  opts: { sort: MissingSort; q: string; page: number },
) {
  return useQuery({
    queryKey: ["gaps", collectionId, "missing", catalogId, opts],
    enabled: Boolean(collectionId && catalogId),
    placeholderData: keepPreviousData,
    queryFn: () =>
      gapsApi.missing(collectionId as string, catalogId as string, {
        sort: opts.sort,
        q: opts.q,
        skip: (opts.page - 1) * MISSING_PAGE_SIZE,
        limit: MISSING_PAGE_SIZE,
      }),
  });
}

export function useAddMissingToWishlist(collectionId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (catalogItemId: string) =>
      wishlistApi.create({ collectionId: collectionId as string, catalogItemId }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["gaps", collectionId] });
      await qc.invalidateQueries({ queryKey: ["wishlist"] });
    },
  });
}
